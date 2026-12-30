// Dati di consumo di tutti gli account che Paseo conosce su questo computer: cache breve, ultimo dato
// buono su disco, valori che non tornano indietro. La lettura vera sta in paseo.ts, le conversioni in report.ts.
// Il server non produce testo per l'utente: restituisce codici (RitmoError.code, ProviderUsage.problem).
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { RitmoUsageSchema, type ProviderUsage, type RitmoError, type RitmoUsage } from "../shared/contract";
import { DATA_DIR } from "./config";
import { enableUsage, readEntries, readTools, type Paseo } from "./paseo";
import { configuredProviders } from "./providers";
import { inOrder, otherTools, toProvider, withoutDuplicates } from "./report";

const CACHE_TTL_MS = 30_000;
const LAST_PATH = join(DATA_DIR, "last.json");

let cached: { key: string; startedAt: number; expires: number; pending: boolean; promise: Promise<RitmoUsage> } | null = null;
let lastGood: RitmoUsage | null = null;

// Una richiesta manuale che arriva entro pochi secondi da una lettura gia' in corso si unisce a quella,
// per non lanciare due letture insieme al doppio tocco.
const FORCE_JOIN_MS = 5_000;

export interface UsageRequest {
  force?: boolean | undefined;
  providerId?: string | undefined;
}

// Richieste simultanee condividono la stessa lettura per 30 secondi. force salta la cache e chiede a
// Paseo una lettura nuova, che poi vale anche per le richieste normali che seguono.
export function fetchRitmoUsage(paseo: Paseo, { force = false, providerId }: UsageRequest = {}): Promise<RitmoUsage> {
  const now = Date.now();
  const key = providerId ?? "";
  if (cached && !force && cached.expires > now) return cached.promise;
  if (cached && force && cached.pending && cached.key === key && now - cached.startedAt < FORCE_JOIN_MS) return cached.promise;
  const promise = loadUsage(paseo, force, providerId);
  const entry = { key, startedAt: now, expires: now + CACHE_TTL_MS, pending: true, promise };
  promise.finally(() => {
    entry.pending = false;
  }).catch(() => {});
  cached = entry;
  return promise;
}

export async function enableAndRead(paseo: Paseo): Promise<RitmoUsage> {
  const error = await enableUsage(paseo);
  return error ? fallback(error) : fetchRitmoUsage(paseo, { force: true });
}

// TRAPPOLA: quando Paseo non riesce a leggere un provider (es. limite di richieste di Claude) restituisce
// `lastSuccessful`, che puo' essere piu' vecchio di una lettura gia' vista da noi. SINTOMO: la percentuale
// oscilla fra due valori (22% poi 20%). Nella stessa finestra il valore non puo' scendere, quindi si tiene
// in memoria il massimo gia' visto per ogni finestra (stesso reset, entro 2 minuti).
const SAME_RESET_TOLERANCE_MS = 2 * 60 * 1000;
const seen = new Map<string, { usedPct: number; resetsAt: string | null }>();

function sameReset(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  const diff = Math.abs(Date.parse(a) - Date.parse(b));
  return Number.isNaN(diff) ? a === b : diff <= SAME_RESET_TOLERANCE_MS;
}

function mergeMonotonic(provider: ProviderUsage): ProviderUsage {
  return {
    ...provider,
    windows: provider.windows.map((win) => {
      if (win.usedPct === null) return win;
      const key = `${provider.id}:${win.id}`;
      const memory = seen.get(key);
      if (memory && sameReset(memory.resetsAt, win.resetsAt) && memory.usedPct > win.usedPct) {
        return { ...win, usedPct: memory.usedPct, remainingPct: Math.max(0, 100 - memory.usedPct) };
      }
      seen.set(key, { usedPct: win.usedPct, resetsAt: win.resetsAt });
      return win;
    }),
  };
}

const hasData = ({ windows, balances }: ProviderUsage) => windows.length + balances.length > 0;

/** L'ultimo dato buono, anche dopo un riavvio del plugin. */
async function remembered(): Promise<RitmoUsage | null> {
  if (lastGood) return lastGood;
  try {
    const parsed = RitmoUsageSchema.safeParse(JSON.parse(await readFile(LAST_PATH, "utf8")));
    if (parsed.success) lastGood ??= parsed.data;
  } catch {
    // Nessun dato salvato: normale al primo avvio.
  }
  return lastGood;
}

async function remember(usage: RitmoUsage): Promise<void> {
  lastGood = usage;
  // L'account (un'email) non serve su disco.
  const data = { ...usage, providers: usage.providers.map((provider) => ({ ...provider, account: null })) };
  const tmp = `${LAST_PATH}.${randomUUID()}.tmp`;
  try {
    await mkdir(dirname(LAST_PATH), { recursive: true });
    await writeFile(tmp, JSON.stringify(data), { encoding: "utf8", mode: 0o600 });
    await rename(tmp, LAST_PATH);
  } catch (error) {
    console.warn("[usage-pace] last reading not saved", (error as NodeJS.ErrnoException).code);
  }
}

async function loadUsage(paseo: Paseo, force: boolean, providerId?: string): Promise<RitmoUsage> {
  const [read, tools, before] = await Promise.all([readEntries(paseo, { force, providerId }), readTools(paseo), remembered()]);
  if (!read.ok) return fallback(read.error);

  const configured = configuredProviders();
  const entries = inOrder(withoutDuplicates(read.entries));
  const previous = new Map((before?.providers ?? []).map((provider) => [provider.id, provider]));
  const fresh = entries.map((entry) => {
    const provider = mergeMonotonic(toProvider(entry, configured));
    const old = previous.get(provider.id);
    if (hasData(provider) || !provider.problem || !old || !hasData(old)) return provider;
    // Questo fornitore non risponde: si vede il suo ultimo dato, con la sua ora.
    return { ...provider, plan: old.plan, windows: old.windows, balances: old.balances, readAt: old.readAt, showingLastReading: true };
  });

  let providers = fresh;
  if (read.partial && before) {
    // Lettura di un solo fornitore, o tempo scaduto a meta': gli altri restano com'erano.
    const byId = new Map(fresh.map((provider) => [provider.id, provider]));
    providers = before.providers.map((provider) => byId.get(provider.id) ?? provider);
    providers.push(...fresh.filter(({ id }) => !previous.has(id)));
  }
  const usage: RitmoUsage = {
    providers,
    others: read.partial && before ? before.others : otherTools(tools, entries, configured),
    fetchedAt: new Date().toISOString(),
    stale: false,
    error: null,
  };
  await remember(usage);
  return usage;
}

// Se la lettura fallisce restituisce l'ultimo risultato buono, marcato come vecchio.
async function fallback(error: RitmoError): Promise<RitmoUsage> {
  const last = await remembered();
  if (last) return { ...last, stale: true, error };
  return { providers: [], others: [], fetchedAt: new Date().toISOString(), stale: false, error };
}
