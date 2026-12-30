// Come il plugin parla con Paseo. Prima l'SDK, che passa dalla connessione gia' aperta fra plugin e motore e
// quindi non dipende da dove sta il comando `paseo`; poi il comando, per le versioni senza paseo.usage.
// Non si chiama mai da soli un endpoint di Claude: piu' lettori insieme finiscono nel limite di richieste.
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { RitmoError } from "../shared/contract";
import { paseoCommands, type PaseoCommand } from "./command";
import { errorCode, parseEntries, type Entry, type ToolSnapshot } from "./report";

export type Paseo = PluginHandlerContext["paseo"];
// Le versioni piu' vecchie di Paseo non hanno questi pezzi, anche se i tipi li danno per certi.
type OlderPaseo = { usage?: Paseo["usage"]; providers?: Partial<Paseo["providers"]>; config?: Partial<Paseo["config"]> };

const READ_TIMEOUT_MS = 12_000;
// Una rilettura vera interroga i fornitori uno per uno: Antigravity e Codex avviano un programma.
const REFRESH_TIMEOUT_MS = 25_000;
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
const EXTRA_PATH = [join(homedir(), ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"];

export type ReadResult = { ok: true; entries: Entry[]; partial: boolean } | { ok: false; error: RitmoError };

const failed = (code: RitmoError["code"], message: string): { ok: false; error: RitmoError } => ({ ok: false, error: { code, message } });
const textOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Timed out")), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

type RunResult = { stdout: string } | { error: RitmoError };

export function runPaseo(args: string[], timeout: number, candidates: PaseoCommand[] = paseoCommands()): Promise<RunResult> {
  const [command, ...rest] = candidates as [PaseoCommand, ...PaseoCommand[]];
  return new Promise((resolve) => {
    execFile(
      command.bin,
      [...command.prefix, ...args],
      {
        timeout,
        maxBuffer: MAX_OUTPUT_BYTES,
        windowsHide: true,
        env: {
          ...process.env,
          PATH: [process.env.PATH ?? "", ...EXTRA_PATH].join(delimiter),
          ...(command.electron ? { ELECTRON_RUN_AS_NODE: "1", PASEO_NODE_ENV: "production" } : {}),
        },
      },
      (error, stdout, stderr) => {
        if (!error) return resolve({ stdout });
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          if (rest.length > 0) return resolve(runPaseo(args, timeout, rest));
          return resolve(failed("not_installed", "The Paseo command could not be found on this computer."));
        }
        if (error.killed) return resolve(failed("timeout", "Paseo did not respond in time."));
        // TRAPPOLA: con --json la causa vera sta su stdout anche quando il comando fallisce.
        return resolve(failed(errorCode(`${stdout} ${stderr}`), "Could not read usage from Paseo."));
      },
    );
  });
}

export async function readEntries(paseo: Paseo, options: { force: boolean; providerId?: string | undefined }): Promise<ReadResult> {
  const timeout = options.force ? REFRESH_TIMEOUT_MS : READ_TIMEOUT_MS;
  const usage = (paseo as OlderPaseo).usage;
  if (usage) {
    const arrived = new Map<string, unknown>();
    try {
      const { reports } = await withTimeout(
        usage.list({
          forceRefresh: options.force,
          ...(options.providerId ? { reportIds: [options.providerId] } : {}),
          onReport: (report) => void arrived.set(report.id, report),
        }),
        timeout,
      );
      const entries = parseEntries(reports);
      if (entries) return { ok: true, entries, partial: options.providerId !== undefined };
    } catch (error) {
      if (errorCode(textOf(error)) === "usage_off") return failed("usage_off", "Usage is off on this host.");
      // Un fornitore lento non deve nascondere quelli gia' arrivati.
      const entries = parseEntries([...arrived.values()]);
      if (entries?.length) return { ok: true, entries, partial: true };
    }
  }
  const run = await runPaseo(["usage", "ls", "--json", ...(options.force ? ["--refresh"] : [])], timeout);
  if ("error" in run) return { ok: false, error: run.error };
  try {
    const entries = parseEntries(JSON.parse(run.stdout));
    if (entries) return { ok: true, entries, partial: false };
  } catch {
    // Non e' JSON: stesso esito di un formato sconosciuto.
  }
  return failed("bad_output", "Paseo data is not in the expected format.");
}

/** Gli strumenti attivi in Paseo. Vuoto se la versione non lo sa dire. */
export async function readTools(paseo: Paseo): Promise<ToolSnapshot[]> {
  try {
    const snapshot = (paseo as OlderPaseo).providers?.snapshot;
    return snapshot ? (await withTimeout(snapshot.call(paseo.providers), 4_000)).entries : [];
  } catch {
    return [];
  }
}

/** Riaccende la lettura dei consumi con l'impostazione ufficiale di Paseo. Vale subito, senza riavvio. */
export async function enableUsage(paseo: Paseo): Promise<RitmoError | null> {
  try {
    const patch = (paseo as OlderPaseo).config?.patch;
    if (patch) {
      await withTimeout(patch.call(paseo.config, { usage: { enabled: true } }), READ_TIMEOUT_MS);
      return null;
    }
  } catch (error) {
    console.warn(`[usage-pace] config.patch failed: ${textOf(error)}`);
  }
  const run = await runPaseo(["daemon", "config", "set", "daemon.usage.enabled", "true"], READ_TIMEOUT_MS);
  return "error" in run ? run.error : null;
}
