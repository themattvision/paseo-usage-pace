// Cosa mostrare di un limite: numeri, ritmo e colore, uguali per riga in fondo, pillola e pagina.
// Funzioni pure. Un colore nullo vuol dire "nessun dato": mai verde, il verde e' solo per cio' che va bene.
import type { ProviderUsage, Pin, RitmoConfig, UsageBalance, UsageWindow } from "./contract.ts";
import { paceColor, paceFor, RED_START } from "./pace.ts";

export interface Reading {
  usedPct: number | null;
  remainingPct: number | null;
  /** Tempo trascorso della finestra, da 0 a 100. Null senza durata o rinnovo. */
  elapsedPct: number | null;
  diffPct: number | null;
  color: string | null;
  /** Il numero e' di prima del rinnovo: quello nuovo non si conosce ancora. */
  renewed: boolean;
}

const EMPTY: Reading = { usedPct: null, remainingPct: null, elapsedPct: null, diffPct: null, color: null, renewed: false };
// Margine sull'orario del rinnovo, per non far sparire il numero mentre arriva la lettura successiva.
const RENEWAL_GRACE_MS = 2 * 60 * 1000;

/** Senza un ritmo il colore dice solo quanto resta: giallo dal 75% usato, rosso dal 90%. */
export function levelColor(usedPct: number): string {
  return paceColor(usedPct >= 90 ? 2 * RED_START : usedPct >= 75 ? RED_START : 0);
}

export function readWindow(win: UsageWindow, now: number): Reading {
  if (win.usedPct === null) return EMPTY;
  const reset = win.resetsAt ? Date.parse(win.resetsAt) : Number.NaN;
  if (now > reset + RENEWAL_GRACE_MS) return { ...EMPTY, renewed: true };
  const usedPct = Math.min(100, Math.max(0, win.usedPct));
  const pace = paceFor(usedPct, win.durationSec ?? 0, win.resetsAt, now);
  return {
    usedPct,
    remainingPct: 100 - usedPct,
    ...pace,
    // Finita e' finita: rosso anche se il ritmo era giusto.
    color: usedPct >= 100 ? levelColor(100) : pace.diffPct === null ? levelColor(usedPct) : paceColor(pace.diffPct),
    renewed: false,
  };
}

/** Un saldo ha una barra solo se il fornitore dice anche il totale. */
export function readBalance(balance: UsageBalance): Reading {
  if (!balance.limit || balance.limit <= 0) return EMPTY;
  const used = balance.used ?? (balance.remaining === null ? null : balance.limit - balance.remaining);
  if (used === null) return EMPTY;
  const usedPct = Math.min(100, Math.max(0, (used / balance.limit) * 100));
  return { ...EMPTY, usedPct, remainingPct: 100 - usedPct, color: levelColor(usedPct) };
}

export type Choice =
  | { kind: "window"; provider: ProviderUsage; id: string; window: UsageWindow }
  | { kind: "balance"; provider: ProviderUsage; id: string; balance: UsageBalance };

const BALANCE = "balance:";

/** Tutto cio' che di un account si puo' mostrare nella riga, nell'ordine della pagina. */
export function choicesOf(provider: ProviderUsage): Choice[] {
  return [
    ...provider.windows.map((window) => ({ kind: "window", provider, id: window.id, window }) as const),
    ...provider.balances.map((balance) => ({ kind: "balance", provider, id: `${BALANCE}${balance.id}`, balance }) as const),
  ];
}

/** Il fornitore, senza l'account: "codex-command:x" (la nostra fonte) e "codex:y" (quella di Paseo) sono Codex. */
export const familyOf = (providerId: string) => (providerId.split(":")[0] ?? providerId).replace(/-(command|provider|host)$/, "");

const shortest = (choices: Choice[]): Choice | null =>
  [...choices].sort((a, b) => {
    const length = (choice: Choice) => (choice.kind === "window" ? (choice.window.durationSec ?? 1e12) : 1e13);
    return length(a) - length(b);
  })[0] ?? null;

/**
 * Un fissato. Se quell'account o quella finestra in questo momento non ci sono (Claude toglie la finestra da 5 ore
 * quando non e' in uso, un account nuovo cambia id) si resta sullo stesso fornitore.
 */
function resolve(providers: readonly ProviderUsage[], pin: Pin): Choice | null {
  const family = providers.filter(({ id }) => familyOf(id) === familyOf(pin.providerId));
  const provider = providers.find(({ id }) => id === pin.providerId) ?? family.find((p) => choicesOf(p).length > 0);
  if (!provider) return null;
  const choices = choicesOf(provider);
  return choices.find(({ id }) => id === pin.windowId) ?? shortest(choices);
}

/** Senza fissati, il limite piu' corto del primo fornitore che ne ha uno, in ordine fisso per nome. */
function fallback(providers: readonly ProviderUsage[]): Choice | null {
  const ordered = [...providers].sort((a, b) => a.name.localeCompare(b.name));
  for (const kind of ["window", "balance"] as const) {
    for (const provider of ordered) {
      const found = shortest(choicesOf(provider).filter((choice) => choice.kind === kind));
      if (found) return found;
    }
  }
  return null;
}

const pinOf = (choice: Choice): Pin => ({ providerId: choice.provider.id, windowId: choice.id });
export const sameChoice = (a: Choice | null, b: Choice | null) => a !== null && b !== null && a.id === b.id && a.provider.id === b.provider.id;
export const includesChoice = (list: readonly Choice[], choice: Choice) => list.some((item) => sameChoice(item, choice));

/** I fissati salvati con cio' che mostrano adesso. Il salvato non si riscrive quando una finestra manca per un po'. */
function savedPins(providers: readonly ProviderUsage[], { pins, footer }: RitmoConfig): { pin: Pin; choice: Choice | null }[] {
  const saved = (pins.length > 0 ? pins : footer ? [footer] : []).map((pin) => ({ pin, choice: resolve(providers, pin) }));
  if (saved.some(({ choice }) => choice)) return saved;
  const choice = fallback(providers);
  return choice ? [...saved, { pin: pinOf(choice), choice }] : saved;
}

export type View = { shown: Choice[]; pinned: Choice[]; solo: boolean };

/** `shown` e' cio' che si vede adesso, `pinned` tutti i fissati. Sono diversi solo in modalita' "solo questo". */
export function viewOf(providers: readonly ProviderUsage[], config: RitmoConfig): View {
  const pinned: Choice[] = [];
  for (const { choice } of savedPins(providers, config)) if (choice && !includesChoice(pinned, choice)) pinned.push(choice);
  const one = config.solo && config.footer && pinned.length > 1 ? resolve(providers, config.footer) : null;
  return one ? { shown: [one], pinned, solo: true } : { shown: pinned, pinned, solo: false };
}

/**
 * Fissa o toglie. Quando se ne vede uno solo un tocco non toglie mai: riporta tutti, con quello toccato.
 * L'ultimo rimasto non si toglie, la riga non resta mai vuota.
 */
export function togglePin(providers: readonly ProviderUsage[], config: RitmoConfig, choice: Choice): RitmoConfig {
  const saved = savedPins(providers, config);
  const { pinned, solo } = viewOf(providers, config);
  const removing = !solo && pinned.length > 1 && includesChoice(pinned, choice);
  const pins = removing ? saved.filter((item) => !sameChoice(item.choice, choice)).map(({ pin }) => pin) : saved.map(({ pin }) => pin);
  if (!includesChoice(pinned, choice)) pins.push(pinOf(choice));
  return { footer: pins[0] ?? null, pins, solo: false };
}

/** Si vede solo questo. Se non era fissato lo diventa, cosi' resta anche quando tornano gli altri. */
export function onlyPin(providers: readonly ProviderUsage[], config: RitmoConfig, choice: Choice): RitmoConfig {
  const pins = savedPins(providers, config).map(({ pin }) => pin);
  if (!includesChoice(viewOf(providers, config).pinned, choice)) pins.push(pinOf(choice));
  return { footer: pinOf(choice), pins, solo: pins.length > 1 };
}

export const allPins = (config: RitmoConfig): RitmoConfig => ({ ...config, footer: config.pins[0] ?? config.footer, solo: false });

/** Sopra una chat, fra quelli in vista, il consumo dello strumento che la fa girare; altrimenti il primo. */
export function choiceForAgent(shown: readonly Choice[], agentProvider: string): Choice | null {
  return shown.find(({ provider }) => provider.toolIds.includes(agentProvider)) ?? shown.find(({ provider }) => familyOf(provider.id) === familyOf(agentProvider)) ?? shown[0] ?? null;
}
