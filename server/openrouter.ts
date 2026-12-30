// Fonte "OpenRouter": credito, spesa e limiti della chiave usata da un provider configurato in Paseo.
// Paseo legge OpenRouter solo se la chiave sta nell'ambiente del suo motore (OPENROUTER_API_KEY); qui si
// coprono le chiavi scritte nei singoli provider. Endpoint ufficiali: /api/v1/key e /api/v1/credits.
// La chiave va solo a openrouter.ai.
import type { UsageAccount, UsageBalance, UsageReport, UsageWindow } from "@getpaseo/plugin/server/usage";
import { z } from "zod";
import type { ConfiguredProvider } from "./providers";

const DAY = 24 * 60 * 60;
const INTERVALS: Record<string, { label: string; seconds: number }> = {
  daily: { label: "Daily", seconds: DAY },
  weekly: { label: "Weekly", seconds: 7 * DAY },
  monthly: { label: "Monthly", seconds: 30 * DAY },
};

const number = z.number().nullish();
const KeySchema = z.object({
  data: z.object({
    limit: number,
    limit_remaining: number,
    limit_reset: z.string().nullish(),
    usage_daily: number,
    usage_weekly: number,
    usage_monthly: number,
    free_model_daily_requests: z.object({ used: z.number(), limit: z.number() }).nullish().catch(null),
  }),
});
const CreditsSchema = z.object({ data: z.object({ total_credits: z.number(), total_usage: z.number() }) });

/** Un account per chiave: due provider con la stessa chiave contano una volta sola. */
export function openRouterAccounts(providers: readonly ConfiguredProvider[], hostKey?: string): UsageAccount[] {
  const seen = new Set<string>(hostKey ? [hostKey.trim()] : []);
  return providers.flatMap(({ id, label, openRouterKey }) => {
    if (!openRouterKey || seen.has(openRouterKey)) return [];
    seen.add(openRouterKey);
    return [{ key: id.replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 128), label, provider: id, input: { provider: id } }];
  });
}

/** Il giorno di OpenRouter finisce a mezzanotte UTC. */
const nextUtcMidnight = (now: number) => new Date((Math.floor(now / 86_400_000) + 1) * 86_400_000).toISOString();

export function openRouterReport(keyBody: unknown, creditsBody: unknown, now = Date.now()): UsageReport {
  const key = KeySchema.parse(keyBody).data;
  const credits = CreditsSchema.safeParse(creditsBody);
  const windows: UsageWindow[] = [];
  const free = key.free_model_daily_requests;
  if (free && free.limit > 0) {
    const usedPct = Math.min(100, (free.used / free.limit) * 100);
    windows.push({
      id: "free_daily",
      label: "Free models · Daily",
      shortLabel: "free",
      usedPct,
      remainingPct: 100 - usedPct,
      durationSeconds: DAY,
      resetsAt: nextUtcMidnight(now),
      summary: true,
    });
  }
  if (key.limit && key.limit > 0 && key.limit_remaining != null) {
    const usedPct = Math.min(100, Math.max(0, ((key.limit - key.limit_remaining) / key.limit) * 100));
    const interval = INTERVALS[key.limit_reset ?? ""];
    windows.push({
      id: "key_limit",
      label: interval ? `Key limit · ${interval.label}` : "Key limit",
      shortLabel: "key",
      usedPct,
      remainingPct: 100 - usedPct,
      ...(interval ? { durationSeconds: interval.seconds } : {}),
      summary: true,
    });
  }
  const balances: UsageBalance[] = [];
  if (credits.success) {
    const { total_credits: total, total_usage: used } = credits.data.data;
    balances.push({ id: "credits", label: "Credits", shortLabel: "", used, remaining: Math.max(0, total - used), limit: total, unit: "usd" });
  }
  for (const [id, label, used] of [
    ["spend_daily", "Spent today", key.usage_daily],
    ["spend_weekly", "Spent this week", key.usage_weekly],
    ["spend_monthly", "Spent this month", key.usage_monthly],
  ] as const) {
    if (used != null) balances.push({ id, label, used, unit: "usd" });
  }
  return { status: "available", windows, balances };
}

export async function fetchOpenRouter(input: unknown, providers: readonly ConfiguredProvider[], request: typeof fetch = fetch): Promise<UsageReport> {
  const { provider } = z.object({ provider: z.string() }).parse(input);
  const token = providers.find(({ id }) => id === provider)?.openRouterKey;
  if (!token) throw new Error("The OpenRouter key is no longer configured.");
  const get = (path: string) =>
    request(`https://openrouter.ai/api/v1/${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "error",
      signal: (AbortSignal as unknown as { timeout(ms: number): AbortSignal }).timeout(10_000),
    });
  // Il credito puo' essere vietato alle chiavi normali: in quel caso resta il resto.
  const [key, credits] = await Promise.all([get("key"), get("credits").catch(() => null)]);
  if (key.status === 401 || key.status === 403) {
    return { status: "unavailable", problem: { kind: "rejected", status: key.status } };
  }
  if (key.status === 429) return { status: "error", error: "OpenRouter rate limit" };
  if (!key.ok) throw new Error(`OpenRouter returned ${key.status}`);
  return openRouterReport(await key.json(), credits?.ok ? await credits.json() : null);
}
