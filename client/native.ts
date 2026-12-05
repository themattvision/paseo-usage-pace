// SOLO TELEFONI NATIVI: toglie il ritaglio allo slot dell'icona, cosi' il mesh disegnato dentro
// l'icona puo' coprire l'INTERA pillola. L'app iOS di Paseo (React Native 0.86, nuova architettura)
// espone sui ref le API dei nodi (parentElement, getBoundingClientRect) e setNativeProps. Dipende
// dalla struttura della pillola: se qualcosa non torna si ritorna frame null e resta il tondino.

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface NativeNode {
  parentElement?: NativeNode | null;
  children?: ArrayLike<NativeNode>;
  getBoundingClientRect?(): Rect;
  setNativeProps?(props: { style: Record<string, unknown> }): void;
}

export interface PillFrame {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface NativePaint {
  frame: PillFrame | null;
  /** Cosa si e' trovato, per i log del plugin (nessun dato dell'utente). */
  report: string;
}

const describe = (rect: Rect | undefined) =>
  rect ? `${Math.round(rect.x)},${Math.round(rect.y)} ${Math.round(rect.width)}x${Math.round(rect.height)}` : "?";

export function paintNativePill(node: unknown, textColor: string): NativePaint {
  try {
    const anchor = node as NativeNode | null;
    const slot = anchor?.parentElement;
    const pill = slot?.parentElement;
    const own = anchor?.getBoundingClientRect?.();
    const slotRect = slot?.getBoundingClientRect?.();
    const rect = pill?.getBoundingClientRect?.();
    const report = `anchor ${describe(own)} slot ${describe(slotRect)} pill ${describe(rect)} setNativeProps ${typeof slot?.setNativeProps}`;
    const plausible =
      own && slotRect && rect && slotRect.width <= 18 && rect.height >= 20 && rect.height <= 56 && rect.width > slotRect.width + 16;
    if (!plausible || typeof slot?.setNativeProps !== "function") return { frame: null, report };
    slot.setNativeProps({ style: { overflow: "visible" } });
    const siblings = Array.from(pill?.children ?? []);
    for (const sibling of siblings) {
      if (sibling !== slot) sibling.setNativeProps?.({ style: { color: textColor } });
    }
    return {
      frame: { left: rect.x - own.x, top: rect.y - own.y, width: rect.width, height: rect.height },
      report: `${report} figli ${siblings.length}`,
    };
  } catch (error) {
    return { frame: null, report: `errore ${error instanceof Error ? error.message : String(error)}` };
  }
}
