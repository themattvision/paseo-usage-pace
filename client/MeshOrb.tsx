import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, View } from "react-native";
import { meshColors } from "../shared/pace";

// Mini mesh gradient organico nel tondino dell'icona della pillola (richiesta dell'utente, 5 dicembre
// 2026). La pillola intera non si puo' disegnare: l'app taglia tutto quello che esce dallo slot
// dell'icona (16x16, overflow hidden). Niente Skia nei plugin: tre macchie sfocate con boxShadow
// che girano con armoniche intere, quindi il giro si chiude senza scatti.
const SIZE = 16;
const BLOB = 9;
const LOOP_MS = 9_000;
const STEPS = Array.from({ length: 25 }, (_, i) => i / 24);

const BLOBS = [
  { x: -2, y: -2, ampX: 5, ampY: 4, hx: 1, hy: 2, phase: 0 },
  { x: 9, y: 1, ampX: 4, ampY: 6, hx: 2, hy: 1, phase: 2.1 },
  { x: 3, y: 9, ampX: 6, ampY: 4, hx: 1, hy: 1, phase: 4.2 },
] as const;

function useLoop(): Animated.Value {
  const [time] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let animation: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || cancelled) return;
      animation = Animated.loop(
        Animated.timing(time, {
          toValue: 1,
          duration: LOOP_MS,
          easing: Easing.linear,
          useNativeDriver: Platform.OS !== "web",
          isInteraction: false,
        }),
      );
      animation.start();
    });
    return () => {
      cancelled = true;
      animation?.stop();
    };
  }, [time]);
  return time;
}

function wave(time: Animated.Value, amp: number, harmonic: number, phase: number) {
  return time.interpolate({
    inputRange: STEPS,
    outputRange: STEPS.map((s) => amp * Math.sin(s * 2 * Math.PI * harmonic + phase)),
  });
}

export function MeshOrb({ color, children }: { color: string; children?: ReactNode }) {
  const time = useLoop();
  const colors = meshColors(color);
  return (
    <View
      style={{
        width: SIZE,
        height: SIZE,
        borderRadius: SIZE / 2,
        overflow: "hidden",
        backgroundColor: color,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {BLOBS.map((blob, index) => {
        const tint = colors[(index + 1) % 3] as string;
        return (
          <Animated.View
            key={blob.phase}
            style={{
              position: "absolute",
              left: blob.x,
              top: blob.y,
              width: BLOB,
              height: BLOB,
              borderRadius: BLOB / 2,
              backgroundColor: tint,
              boxShadow: `0px 0px 5px 2px ${tint}`,
              transform: [
                { translateX: wave(time, blob.ampX, blob.hx, blob.phase) },
                { translateY: wave(time, blob.ampY, blob.hy, blob.phase * 1.3) },
              ],
            }}
          />
        );
      })}
      {/* View propria con zIndex: sul web le macchie assolute coprirebbero l'svg. */}
      <View style={{ zIndex: 1 }}>{children}</View>
    </View>
  );
}
