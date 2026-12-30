// Fonte "Codex" per chi avvia Codex con un comando proprio. Paseo in quel caso salta la sua lettura
// (un comando diverso da "codex" potrebbe usare un altro accesso) e SINTOMO: Codex sparisce dai consumi.
// Qui si chiede il limite allo stesso comando con il suo server ufficiale (`codex app-server`,
// account/rateLimits/read): le credenziali le usa Codex, il plugin non le vede. Paseo da' il comando di avvio
// solo alle sue fonti, quindi qui arriva dalla configurazione (providers.ts).
import type { ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";
import type { UsageAccount, UsageReport, UsageScope, UsageWindow } from "@getpaseo/plugin/server/usage";
import { z } from "zod";
import type { ConfiguredProvider } from "./providers";

const READ_TIMEOUT_MS = 12_000;

type Launch = NonNullable<ConfiguredProvider["launch"]>;
export interface Processes {
  spawn(command: string, args: string[], options: { env: NodeJS.ProcessEnv; stdio: "pipe"; windowsHide: boolean }): ChildProcess;
  stop(child: ChildProcess): unknown;
}

const LimitSchema = z.object({
  usedPercent: z.number(),
  windowDurationMins: z.number().nullish(),
  resetsAt: z.number().nullish(),
});
const LimitsSchema = z.object({
  rateLimits: z.object({
    primary: LimitSchema.nullish(),
    secondary: LimitSchema.nullish(),
    credits: z.object({ balance: z.coerce.number().nullish().catch(null) }).nullish(),
    planType: z.string().nullish(),
  }),
});
const AccountSchema = z.object({ account: z.object({ email: z.string().nullish() }).nullish() });

/** Vero quando il comando non e' Codex stesso, il solo caso che Paseo non copre. */
export function isCustomCodex(launch: Launch | null | undefined): launch is Launch {
  const name = launch?.command.split(/[\\/]/).pop() ?? "codex";
  return !/^codex(\.exe|\.cmd)?$/i.test(name);
}

function toWindow(limit: z.infer<typeof LimitSchema>, slot: "primary" | "secondary"): UsageWindow {
  const minutes = limit.windowDurationMins ?? null;
  // Stessi id e nomi della fonte di Paseo, cosi' la scelta salvata vale con tutte e due.
  const name =
    minutes === 300
      ? { id: "five_hour", label: "5-hour", shortLabel: "5h" }
      : minutes === 10_080
        ? { id: "weekly", label: "Weekly", shortLabel: "wk" }
        : { id: `unknown_${slot}`, label: slot === "primary" ? "Primary limit" : "Secondary limit" };
  const usedPct = Math.min(100, Math.max(0, limit.usedPercent));
  return {
    ...name,
    summary: true,
    usedPct,
    remainingPct: 100 - usedPct,
    resetsAt: limit.resetsAt ? new Date(limit.resetsAt * 1000).toISOString() : null,
    ...(minutes ? { durationSeconds: minutes * 60 } : {}),
  };
}

export function codexReport(result: unknown): UsageReport {
  const { rateLimits } = LimitsSchema.parse(result);
  const credits = rateLimits.credits?.balance;
  return {
    status: "available",
    ...(rateLimits.planType ? { planLabel: rateLimits.planType } : {}),
    windows: (["primary", "secondary"] as const).flatMap((slot) => {
      const limit = rateLimits[slot];
      return limit ? [toWindow(limit, slot)] : [];
    }),
    balances: credits == null ? [] : [{ id: "credits", label: "Credits", shortLabel: "cr", remaining: credits, unit: "credits" }],
  };
}

function readLimits(launch: Launch, { spawn, stop }: Processes): Promise<{ limits: unknown; email: string | null }> {
  return new Promise((resolve, reject) => {
    const child = spawn(launch.command, [...launch.args, "app-server"], { env: { ...process.env, ...launch.env }, stdio: "pipe", windowsHide: true });
    let limits: unknown = null;
    let done = false;
    const finish = (error: Error | null, email: string | null = null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      void Promise.resolve(stop(child)).catch(() => {});
      if (error) reject(error);
      else resolve({ limits, email });
    };
    const timer = setTimeout(() => finish(limits ? null : new Error("Codex did not answer in time.")), READ_TIMEOUT_MS);
    child.on("error", (error) => finish(error));
    child.on("exit", () => finish(limits ? null : new Error("Codex closed before answering.")));
    child.stdin?.on("error", () => {});
    child.stderr?.resume();
    const send = (message: object) => child.stdin?.write(`${JSON.stringify(message)}\n`);
    if (child.stdout) {
      createInterface({ input: child.stdout }).on("line", (line) => {
        let message: { id?: number; result?: unknown; error?: { message?: string } };
        try {
          message = JSON.parse(line);
        } catch {
          return;
        }
        if (message.id === 1) {
          send({ method: "initialized" });
          send({ id: 2, method: "account/rateLimits/read" });
        } else if (message.id === 2) {
          if (message.error) return finish(new Error(message.error.message ?? "Codex refused the request."));
          limits = message.result;
          send({ id: 3, method: "account/read", params: {} });
        } else if (message.id === 3) {
          finish(null, AccountSchema.safeParse(message.result).data?.account?.email ?? null);
        }
      });
    }
    send({ id: 1, method: "initialize", params: { clientInfo: { name: "usage-pace", title: "Usage Pace", version: "1" } } });
  });
}

export function createCodexSource(configuredLaunch: () => Launch | null | undefined, processes: Processes) {
  let email: string | null = null;
  return {
    discover(scope: UsageScope): UsageAccount[] {
      if (scope.kind === "session" && scope.provider !== "codex") return [];
      if (!isCustomCodex(configuredLaunch())) return [];
      return [{ key: "codex-command", ...(email ? { label: email } : {}), harness: "Codex", provider: "codex", input: {} }];
    },
    async fetch(): Promise<UsageReport> {
      const launch = configuredLaunch();
      if (!isCustomCodex(launch)) throw new Error("Codex is not configured with its own command.");
      const reading = await readLimits(launch, processes);
      email = reading.email;
      return codexReport(reading.limits);
    },
  };
}
