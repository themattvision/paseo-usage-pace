// Strumenti configurati in Paseo su questo computer, letti da config.json. Serve a sapere quali profili
// usano lo stesso account e dove sta una chiave di OpenRouter. Le chiavi restano in questo processo:
// non finiscono mai in risposte, log o file.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

export interface ConfiguredProvider {
  id: string;
  label: string;
  /** Il primo antenato, per esempio "codex" per un profilo che estende codex. */
  root: string;
  /** Ha chiave, indirizzo o cartella propri: non consuma il limite del provider che estende. */
  ownAccount: boolean;
  openRouterKey: string | null;
  /** Il comando con cui Paseo lo avvia, se scritto a mano. */
  launch: { command: string; args: string[]; env: Record<string, string> } | null;
}

const EntrySchema = z.object({
  extends: z.string().optional(),
  label: z.string().optional(),
  enabled: z.boolean().optional(),
  env: z.record(z.string(), z.unknown()).optional().catch(undefined),
  command: z.array(z.string()).nonempty().optional().catch(undefined),
});
const OWN_ACCOUNT = /BASE_URL|API_KEY|AUTH_TOKEN|OAUTH_TOKEN|CONFIG_DIR$|_HOME$/;

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

export function parseProviders(config: unknown, openCodeAuth: unknown = null): ConfiguredProvider[] {
  const raw = (config as { agents?: { providers?: Record<string, unknown> } } | null)?.agents?.providers ?? {};
  const entries = new Map(
    Object.entries(raw).flatMap(([id, value]) => {
      const parsed = EntrySchema.safeParse(value);
      return parsed.success ? [[id, parsed.data] as const] : [];
    }),
  );
  const rootOf = (id: string): string => {
    const visited = new Set<string>();
    let current = id;
    while (!visited.has(current)) {
      visited.add(current);
      current = entries.get(current)?.extends ?? current;
    }
    return current;
  };
  const providers: ConfiguredProvider[] = [];
  for (const [id, entry] of entries) {
    if (entry.enabled === false) continue;
    const env = Object.entries(entry.env ?? {});
    const key = env.map(([, value]) => value).find((value) => typeof value === "string" && value.startsWith("sk-or-"));
    providers.push({
      id,
      label: entry.label ?? id,
      root: rootOf(id),
      ownAccount: env.some(([name]) => OWN_ACCOUNT.test(name)),
      openRouterKey: (key as string | undefined) ?? null,
      launch: entry.command
        ? { command: entry.command[0]!, args: entry.command.slice(1), env: Object.fromEntries(env.filter((pair): pair is [string, string] => typeof pair[1] === "string")) }
        : null,
    });
  }
  const openCodeKey = (openCodeAuth as { openrouter?: { key?: unknown } } | null)?.openrouter?.key;
  if (typeof openCodeKey === "string" && openCodeKey) {
    providers.push({ id: "opencode-openrouter", label: "OpenCode", root: "opencode", ownAccount: true, openRouterKey: openCodeKey, launch: null });
  }
  return providers;
}

export function configuredProviders(): ConfiguredProvider[] {
  const home = process.env.PASEO_HOME || join(homedir(), ".paseo");
  const data = process.env.XDG_DATA_HOME || join(homedir(), ".local", "share");
  return parseProviders(readJson(join(home, "config.json")), readJson(join(data, "opencode", "auth.json")));
}
