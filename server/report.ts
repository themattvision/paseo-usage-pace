// Dai report di Paseo ai dati della UI. Solo funzioni pure, provate in report.test.ts.
import { z } from "zod";
import type { OtherTool, ProviderProblem, ProviderUsage, RitmoError, UsageBalance, UsageWindow } from "../shared/contract";
import { familyOf } from "../shared/summary.ts";
import type { ConfiguredProvider } from "./providers";

const WindowSchema = z.object({
  id: z.string(),
  label: z.string(),
  shortLabel: z.string().nullish(),
  usedPct: z.number().nullish(),
  remainingPct: z.number().nullish(),
  resetsAt: z.string().nullish(),
  durationSeconds: z.number().positive().nullish(),
});
const BalanceSchema = z.object({
  id: z.string(),
  label: z.string(),
  used: z.number().nullish(),
  remaining: z.number().nullish(),
  limit: z.number().nullish(),
  unit: z.enum(["usd", "credits", "requests", "tokens"]),
  resetsAt: z.string().nullish(),
});
const ReportSchema = z.object({
  status: z.string(),
  planLabel: z.string().nullish(),
  observedAt: z.string().nullish(),
  error: z.string().nullish(),
  retryAt: z.string().nullish(),
  problem: z.object({ kind: z.string() }).nullish(),
  windows: z.array(WindowSchema).nullish(),
  balances: z.array(BalanceSchema).nullish(),
});
type Report = z.infer<typeof ReportSchema>;

const EntrySchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  sourceLabel: z.string().nullish(),
  icon: z.string().nullish(),
  account: z.object({ label: z.string().nullish() }).nullish(),
  fetchedAt: z.string().nullish(),
  successfulAt: z.string().nullish(),
  report: ReportSchema.nullish(),
  lastSuccessful: z.object({ fetchedAt: z.string().nullish(), report: ReportSchema }).nullish(),
  refreshDeferred: z.object({ retryAt: z.string().nullish() }).nullish(),
  refresh: z.string().nullish(),
  providerInstances: z.array(z.object({ id: z.string(), label: z.string() })).nullish(),
});
export type Entry = z.infer<typeof EntrySchema>;

/** Una voce in un formato nuovo e sconosciuto si salta: non deve nascondere le altre. */
export function parseEntries(value: unknown): Entry[] | null {
  if (!Array.isArray(value)) return null;
  const entries = value.flatMap((item) => {
    const parsed = EntrySchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
  return entries.length === 0 && value.length > 0 ? null : entries;
}

/** La causa, dal testo tecnico di Paseo (SDK o comando). */
export function errorCode(text: string): RitmoError["code"] {
  if (/usage is (off|disabled)/i.test(text)) return "usage_off";
  if (/DAEMON_UNREACHABLE|DAEMON_NOT_RUNNING|ECONNREFUSED|not running|cannot connect|failed to connect/i.test(text)) return "unreachable";
  if (/timed? ?out|timeout/i.test(text)) return "timeout";
  return "command_failed";
}

// Durata della finestra: prima il dato della fonte, poi id ed etichetta, altrimenti null.
export function windowDurationSec(w: z.infer<typeof WindowSchema>): number | null {
  if (w.durationSeconds) return w.durationSeconds;
  const text = `${w.id} ${w.label} ${w.shortLabel ?? ""}`.toLowerCase();
  if (/five_hour|session/.test(text)) return 5 * 60 * 60;
  if (/weekly|\bweek\b|\bwk\b/.test(text)) return 7 * 24 * 60 * 60;
  const hours = text.match(/(\d+)\s*-?\s*h(?:ours?|rs?)?\b/);
  if (hours) return Number(hours[1]) * 60 * 60;
  const days = text.match(/(\d+)\s*-?\s*d(?:ays?)?\b/);
  if (days) return Number(days[1]) * 24 * 60 * 60;
  return null;
}

const toWindow = (w: z.infer<typeof WindowSchema>): UsageWindow => {
  const usedPct = w.usedPct ?? (w.remainingPct == null ? null : 100 - w.remainingPct);
  return {
    id: w.id,
    label: w.label,
    usedPct,
    remainingPct: w.remainingPct ?? (usedPct === null ? null : Math.max(0, 100 - usedPct)),
    resetsAt: w.resetsAt ?? null,
    durationSec: windowDurationSec(w),
  };
};

const toBalance = (b: z.infer<typeof BalanceSchema>): UsageBalance => ({
  id: b.id,
  label: b.label,
  used: b.used ?? null,
  remaining: b.remaining ?? null,
  limit: b.limit ?? null,
  unit: b.unit,
  resetsAt: b.resetsAt ?? null,
});

function problemOf(report: Report | null | undefined): ProviderProblem {
  if (!report) return "unavailable";
  if (report.status === "not_fetched") return "not_checked";
  if (report.status === "unavailable") {
    const kind = report.problem?.kind;
    return kind === "expired" || kind === "rejected" || kind === "no_quota" ? kind : "unavailable";
  }
  return /rate.?limit|too many requests|\b429\b/i.test(report.error ?? "") ? "rate_limited" : "read_failed";
}

// La nostra fonte (server/codex.ts): Paseo non le associa da solo i provider che la usano.
const isOwnCodex = (entry: Pick<Entry, "sourceId">) => entry.sourceId === "codex-command";
const isOpenRouter = (entry: Pick<Entry, "sourceId">) => entry.sourceId.includes("openrouter");

/** Gli id dei provider di Paseo che consumano il limite di questa voce. */
function toolIds(entry: Entry, configured: readonly ConfiguredProvider[]): Set<string> {
  const direct = (entry.providerInstances ?? []).map(({ id }) => id);
  const ids = new Set(direct);
  const roots = new Set(direct.length > 0 ? direct : [isOwnCodex(entry) ? "codex" : entry.sourceId]);
  for (const provider of configured) {
    const shares = isOpenRouter(entry)
      ? provider.openRouterKey !== null && entry.id.endsWith(`:${provider.id}`)
      : !provider.ownAccount && roots.has(provider.root);
    if (shares) ids.add(provider.id);
  }
  return ids;
}

export function toProvider(entry: Entry, configured: readonly ConfiguredProvider[] = []): ProviderUsage {
  const names = new Map([
    ...(entry.providerInstances ?? []).map(({ id, label }) => [id, label] as const),
    ...configured.filter(({ id, label }) => label !== id).map(({ id, label }) => [id, label] as const),
  ]);
  const live = entry.report?.status === "available" ? entry.report : null;
  const last = entry.lastSuccessful?.report.status === "available" ? entry.lastSuccessful : null;
  const shown = live ?? last?.report ?? null;
  const name = entry.sourceLabel?.trim() || entry.sourceId;
  const ids = [...toolIds(entry, configured)];
  return {
    id: entry.id,
    name,
    iconSvg: entry.icon?.includes("<svg") ? entry.icon : null,
    plan: shown?.planLabel ?? null,
    problem: live ? null : problemOf(entry.report),
    showingLastReading: !live && last !== null,
    readAt: (live ? (live.observedAt ?? entry.successfulAt ?? entry.fetchedAt) : (last?.report.observedAt ?? last?.fetchedAt ?? entry.successfulAt)) ?? null,
    retryAt: (live ? null : (entry.report?.retryAt ?? entry.refreshDeferred?.retryAt)) ?? null,
    manual: entry.refresh === "manual",
    account: entry.account?.label ?? null,
    toolIds: ids,
    tools: ids.map((id) => names.get(id) ?? (id === familyOf(entry.id) ? name : id)),
    windows: (shown?.windows ?? []).map(toWindow),
    balances: (shown?.balances ?? []).map(toBalance),
  };
}

const FIRST = ["claude", "codex"];

/** Ordine fisso per pagina e menu: Paseo ne da' uno diverso a ogni lettura e le schede si scambierebbero di posto. */
export function inOrder(entries: readonly Entry[]): Entry[] {
  const place = (entry: Entry) => (FIRST.includes(familyOf(entry.id)) ? FIRST.indexOf(familyOf(entry.id)) : FIRST.length);
  const name = (entry: Entry) => `${entry.sourceLabel ?? entry.sourceId} ${entry.id}`;
  return [...entries].sort((a, b) => place(a) - place(b) || name(a).localeCompare(name(b)));
}

/** Lo stesso account letto da Paseo e dalla nostra fonte Codex conta una volta sola: resta quella di Paseo. */
export function withoutDuplicates(entries: readonly Entry[]): Entry[] {
  const labels = new Set(entries.filter((e) => e.sourceId === "codex").map((e) => e.account?.label ?? ""));
  return entries.filter((entry) => !isOwnCodex(entry) || !entry.account?.label || !labels.has(entry.account.label));
}

export interface ToolSnapshot {
  provider: string;
  status: string;
  enabled: boolean;
  label?: string | undefined;
  iconSvg?: string | undefined;
}

/** Gli strumenti attivi che nessuna voce copre. Quelli non installati non interessano. */
export function otherTools(snapshot: readonly ToolSnapshot[], entries: readonly Entry[], configured: readonly ConfiguredProvider[]): OtherTool[] {
  const covered = new Set(entries.flatMap((entry) => [...toolIds(entry, configured)]));
  return snapshot
    .filter(({ provider, enabled, status }) => enabled && !covered.has(provider) && (status === "ready" || status === "error"))
    .map(({ provider, status, label, iconSvg }) => ({
      id: provider,
      name: label ?? provider,
      iconSvg: iconSvg?.includes("<svg") ? iconSvg : null,
      reason: status === "error" ? "sign_in" : "no_limit",
    }));
}
