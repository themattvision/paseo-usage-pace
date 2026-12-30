import { Animated, View } from "react-native";
import type { Reading } from "../shared/summary";
import { useMolla, type Theme } from "./ui";

// Barra del consumo RIMANENTE (come una batteria): parte piena a sinistra e si svuota verso lo zero man mano
// che consumi (richiesta dell'utente, 15 novembre 2026). La lineetta sta dove dovresti avere ancora a quel punto
// della finestra se consumassi in modo uniforme: 100 meno il tempo trascorso.
// Colore secondo il ritmo (shared/summary.ts). SENZA DATO la barra resta vuota e senza colore: una barra verde
// piena direbbe che va tutto bene quando non si sa niente (SINTOMO del 30 dicembre 2026).
const MARKER_WIDTH = 3;
const MARKER_OVERSHOOT = 4;

const percent = (value: Animated.Value) => value.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"], extrapolate: "clamp" });

export function PaceBar({ reading, theme, height = 8 }: { reading: Reading | null; theme: Theme; height?: number }) {
  const remaining = reading?.remainingPct ?? null;
  const target = reading?.elapsedPct == null ? null : 100 - reading.elapsedPct;
  const color = reading?.color ?? null;
  const fill = useMolla(remaining ?? 0, 0);
  // Il tratto che manca fino alla lineetta, nello stesso colore ma attenuato.
  const reach = useMolla(Math.max(remaining ?? 0, target ?? 0), 0);

  return (
    <View style={{ flex: 1, height }}>
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, height, borderRadius: height / 2, overflow: "hidden", backgroundColor: theme.colors.border }}>
        {color && target !== null && remaining !== null && remaining < target ? (
          <Animated.View style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: percent(reach), backgroundColor: color, opacity: 0.35 }} />
        ) : null}
        {color ? <Animated.View style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: percent(fill), backgroundColor: color, borderRadius: height / 2 }} /> : null}
      </View>
      {color && target !== null ? (
        <View
          style={{
            position: "absolute",
            top: -MARKER_OVERSHOOT,
            height: height + MARKER_OVERSHOOT * 2,
            width: MARKER_WIDTH,
            left: `${target}%`,
            marginLeft: -MARKER_WIDTH / 2,
            borderRadius: MARKER_WIDTH / 2,
            backgroundColor: theme.colors.foreground,
          }}
        />
      ) : null}
    </View>
  );
}
