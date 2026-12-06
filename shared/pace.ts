// Calcolo del ritmo di consumo. Funzioni pure: nessuna rete, nessun DOM, nessun React Native.
// Non producono testo per l'utente: le frasi le scrive il client con le traduzioni (client/i18n.ts).

export interface PaceResult {
  /** Dove dovresti essere se consumassi in modo uniforme nella finestra, da 0 a 100. Null senza resetsAt. */
  elapsedPct: number | null;
  /** Percentuale usata meno elapsedPct. Negativa o zero vuol dire in vantaggio. */
  diffPct: number | null;
}

const NONE: PaceResult = { elapsedPct: null, diffPct: null };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Margine (punti di rimanente sopra la lineetta) da cui il colore e' verde pieno. */
export const GREEN_MARGIN = 5;
/** Tolleranza: fino a 1 punto sotto la lineetta vale "in pari". */
const EVEN_TOLERANCE = 1;

/**
 * Colore del rimanente rispetto al consumo lineare (richiesta dell'utente, 5 dicembre 2026):
 * sotto la lineetta rosso, in pari giallo, sopra verde, con il giallo sempre piu' pieno
 * avvicinandosi alla lineetta. Si interpola la tinta (HSL), cosi' i passaggi restano saturi.
 * A inizio finestra il margine non puo' superare il tempo trascorso: chi non ha consumato niente
 * e' sempre verde pieno.
 */
export function paceColor(diffPct: number, elapsedPct: number): string {
  const margin = -diffPct;
  if (margin < -EVEN_TOLERANCE) return "hsl(0, 84%, 60%)";
  const full = Math.min(GREEN_MARGIN, elapsedPct);
  const t = margin >= full - 0.01 ? 1 : clamp(margin / full, 0, 1);
  return `hsl(${Math.round(48 + t * (142 - 48))}, ${Math.round(96 - t * 27)}%, ${Math.round(53 - t * 8)}%)`;
}

/** Versione pastello di un colore hsl(): la luminosita' si avvicina al bianco, come il color-mix del web. */
export function pastel(color: string): string {
  const [hue, saturation, light] = color.slice(4, -1).split(",").map((part) => Number.parseFloat(part)) as [number, number, number];
  return `hsl(${hue}, ${saturation}%, ${Math.round(100 - (100 - light) * 0.42)}%)`;
}

/** Lo stesso colore hsl() del tutto trasparente: un gradiente verso 'transparent' sporcherebbe la tinta. */
export function clear(color: string): string {
  return color.replace("hsl(", "hsla(").replace(/\)$/, ", 0)");
}

/** Tre tinte vicine per il mesh gradient: il colore del ritmo, una verso il verde, una verso il rosso. */
export function meshColors(color: string): [string, string, string] {
  const hue = Number(color.slice(4).split(",")[0]);
  const at = (shift: number, light: number) => `hsl(${(hue + shift + 360) % 360}, 90%, ${light}%)`;
  return [color, at(28, 62), at(-24, 50)];
}

export function paceFor(
  usedPct: number,
  durationSec: number,
  resetsAt: string | null,
  nowMs: number,
): PaceResult {
  if (!resetsAt || durationSec <= 0) return NONE;
  const resetMs = Date.parse(resetsAt);
  if (Number.isNaN(resetMs)) return NONE;
  const remainingSec = (resetMs - nowMs) / 1000;
  const elapsedPct = clamp(((durationSec - remainingSec) / durationSec) * 100, 0, 100);
  return { elapsedPct, diffPct: usedPct - elapsedPct };
}

/**
 * Tempo mancante al reset in forma abbreviata universale, per esempio "5d 13h", "1h 50m" o "12m".
 * Scelta: d, h, m valgono in tutte le lingue, quindi non servono traduzioni per le unita.
 */
export function formatRemaining(resetsAt: string, nowMs: number): string {
  const resetMs = Date.parse(resetsAt);
  if (Number.isNaN(resetMs)) return "";
  const totalMin = Math.max(0, Math.floor((resetMs - nowMs) / 60000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const minutes = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}
