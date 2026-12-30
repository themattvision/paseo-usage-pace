import { useTranslation } from "@getpaseo/plugin/client";
import type { RitmoUsage, UsageBalance } from "../shared/contract";
import { formatRemaining } from "../shared/pace";
import { readWindow, type Choice } from "../shared/summary";
import { localeOf, messages } from "./i18n";

// Dai dati alle frasi, uguali per riga, menu e pagina.
export const useTesti = () => {
  const { t, locale } = useTranslation(messages);
  return { t, locale: localeOf(locale) };
};
export type T = ReturnType<typeof useTesti>["t"];

const LABELS = {
  "5-hour": "label.five_hour",
  session: "label.session",
  weekly: "label.weekly",
  week: "label.weekly",
  daily: "label.daily",
  monthly: "label.monthly",
  credits: "label.credits",
  "free models": "label.free_models",
  "key limit": "label.key_limit",
  "primary limit": "label.primary",
  "secondary limit": "label.secondary",
  "spent today": "label.spent_today",
  "spent this week": "label.spent_week",
  "spent this month": "label.spent_month",
} as const;

/** I nomi arrivano in inglese dal fornitore: si traducono quelli noti, gli altri (modelli) restano com'erano. */
export function nameOf(label: string, t: T): string {
  return label
    .replace(/ \(UTC\)$/i, "")
    .split(" · ")
    .map((part) => {
      const key = LABELS[part.toLowerCase() as keyof typeof LABELS];
      return key ? t(key) : part;
    })
    .join(" · ");
}

export const choiceName = (choice: Choice, t: T) => nameOf(choice.kind === "window" ? choice.window.label : choice.balance.label, t);

/** "12,50 $" oppure "2.299", senza parole. */
export function plainAmount(balance: UsageBalance, locale?: string): string {
  const value = balance.remaining ?? balance.used ?? 0;
  if (balance.unit === "usd") return new Intl.NumberFormat(locale, { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol" }).format(value);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
}

/** "2.299 crediti rimasti" per cio' che resta, "0,50 $" per cio' che si e' speso. */
export function amountOf(balance: UsageBalance, t: T, locale: string): string {
  const plain = plainAmount(balance, locale);
  const amount = balance.unit === "usd" ? plain : t(`unit.${balance.unit}`, { amount: plain });
  return balance.remaining === null ? amount : t("common.left", { amount });
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** L'ora se manca (o e' passato) meno di un giorno, con il giorno della settimana fino a sei giorni, oltre con la data. */
export function clockOf(iso: string, locale: string, now: number): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const lontano = Math.abs(date.getTime() - now);
  if (lontano < DAY_MS) return time;
  return `${date.toLocaleDateString(locale, lontano < 6 * DAY_MS ? { weekday: "short" } : { day: "numeric", month: "short" })} ${time}`;
}

/** Il numero di una scelta e la sua nota breve, per la riga e per il menu. Null se il numero non c'e'. */
export function shortValue(choice: Choice, now: number, locale?: string): { value: string; note: string } | null {
  if (choice.kind === "balance") return { value: plainAmount(choice.balance, locale), note: "" };
  const { remainingPct } = readWindow(choice.window, now);
  if (remainingPct === null) return null;
  return { value: `${Math.round(remainingPct)}%`, note: choice.window.resetsAt ? formatRemaining(choice.window.resetsAt, now) : "" };
}

/** Perche' la riga non ha un numero. Mai una barra piena al posto di un dato che non c'e'. */
export function missingReason(usage: RitmoUsage | null, unreachable: boolean, choice: Choice | null, t: T): string {
  if (usage?.error?.code === "usage_off") return t("short.usage_off");
  if (choice?.kind === "window" && choice.window.usedPct !== null) return t("short.renewed");
  if (unreachable || usage?.error) return t("short.error");
  const problem = (choice?.provider ?? usage?.providers.find((provider) => provider.problem))?.problem;
  if (problem === "expired" || problem === "rejected") return t("short.sign_in");
  if (problem === "not_checked") return t("short.not_checked");
  if (problem && problem !== "no_quota") return t("short.error");
  return usage ? t("short.no_limit") : t("common.updating");
}
