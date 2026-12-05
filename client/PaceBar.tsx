import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { View } from "react-native";
import { paceColor } from "../shared/pace";

// Barra del consumo RIMANENTE (come una batteria): parte piena a sinistra e si svuota verso
// lo zero man mano che consumi (richiesta dell'utente, 15 novembre 2026).
// La lineetta nera sta dove dovresti avere ancora a quel punto della finestra se consumassi
// in modo uniforme: 100 meno il tempo trascorso.
// Colore secondo il ritmo (shared/pace.ts, paceColor): verde sopra la lineetta, giallo
// avvicinandosi e in pari, rosso sotto.
// Strati sulla traccia, tutti ancorati a sinistra:
// - pieno: tutto il rimanente reale, nel colore del ritmo;
// - svantaggio (hai MENO rimanente della lineetta): il tratto mancante fino alla lineetta,
//   stesso colore ma attenuato.
type Theme = PluginScreenProps["theme"];

const MARKER_WIDTH = 3;
const MARKER_OVERSHOOT = 4;

interface PaceBarProps {
  /** Percentuale consumata, da 0 a 100. */
  usedPct: number;
  /** Tempo trascorso della finestra, da 0 a 100. Null se non si conosce il reset. */
  elapsedPct: number | null;
  theme: Theme;
  height?: number;
}

function PaceBar({ usedPct, elapsedPct, theme, height = 8 }: PaceBarProps) {
  const remaining = 100 - Math.min(100, Math.max(0, usedPct));
  const hasPace = elapsedPct !== null;
  const paceRemaining = hasPace ? 100 - (elapsedPct as number) : 0;
  const deficit = hasPace && remaining < paceRemaining;
  const solidEnd = remaining;
  // Senza orario di rinnovo non c'e' un ritmo: resta il verde.
  const color = hasPace
    ? paceColor(100 - remaining - (elapsedPct as number), elapsedPct as number)
    : theme.colors.statusSuccess;

  return (
    <View style={{ flex: 1, height }}>
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height,
          borderRadius: height / 2,
          overflow: "hidden",
          backgroundColor: theme.colors.border,
        }}
      >
        {deficit ? (
          <View
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: `${remaining}%`,
              width: `${paceRemaining - remaining}%`,
              backgroundColor: color,
              opacity: 0.35,
            }}
          />
        ) : null}
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            width: `${solidEnd}%`,
            backgroundColor: color,
          }}
        />
      </View>
      {hasPace ? (
        <View
          style={{
            position: "absolute",
            top: -MARKER_OVERSHOOT,
            height: height + MARKER_OVERSHOOT * 2,
            width: MARKER_WIDTH,
            left: `${paceRemaining}%`,
            marginLeft: -MARKER_WIDTH / 2,
            borderRadius: MARKER_WIDTH / 2,
            backgroundColor: theme.colors.foreground,
          }}
        />
      ) : null}
    </View>
  );
}

export { PaceBar };
