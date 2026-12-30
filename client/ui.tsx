import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { sameChoice, type Choice } from "../shared/summary";
import { Icona, type Forma } from "./icone";
import { onRightClick } from "./web";

// I mattoni della pagina e del menu. Misure solo dalla scala 4/8/12/16/24/32.
export type Theme = PluginScreenProps["theme"];

// Angoli continui: cornerShape sul web (dove manca resta l'arrotondamento normale), borderCurve su iOS.
export const squircle = (radius: number): ViewStyle => ({ borderRadius: radius, borderCurve: "continuous", cornerShape: "squircle" }) as ViewStyle;
// L'anello di fuoco del browser e' verde e squadrato: qui il fuoco si vede dal fondo, come il passaggio del mouse.
export const noOutline = (Platform.OS === "web" ? { outlineStyle: "none" } : {}) as ViewStyle;

export const text = {
  title: { fontSize: 18, lineHeight: 24, fontWeight: "700", letterSpacing: -0.2 },
  strong: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
  body: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 13, lineHeight: 18 },
} as const satisfies Record<string, TextStyle>;

export function useFermo(): boolean {
  const [fermo, setFermo] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setFermo);
    const ascolto = AccessibilityInfo.addEventListener("reduceMotionChanged", setFermo);
    return () => ascolto.remove();
  }, []);
  return fermo;
}

// Molla senza rimbalzo che riparte sempre dal punto in cui si trova: si puo' invertire a meta'.
export function useMolla(meta: number, partenza = meta): Animated.Value {
  const fermo = useFermo();
  const valore = useRef(new Animated.Value(partenza)).current;
  useEffect(() => {
    if (fermo) {
      valore.setValue(meta);
      return;
    }
    const moto = Animated.spring(valore, { toValue: meta, stiffness: 260, damping: 32, mass: 1, useNativeDriver: false });
    moto.start();
    return () => moto.stop();
  }, [meta, fermo, valore]);
  return valore;
}

/** Compare salendo di poco. Il ritardo mette in fila le schede. */
export function Appare({ children, ritardo = 0, style }: { children: ReactNode; ritardo?: number; style?: StyleProp<ViewStyle> }) {
  const fermo = useFermo();
  const valore = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const moto = Animated.timing(valore, { toValue: 1, duration: fermo ? 0 : 320, delay: fermo ? 0 : ritardo, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" });
    moto.start();
    return () => moto.stop();
  }, [fermo, ritardo, valore]);
  return (
    <Animated.View style={[{ opacity: valore, transform: [{ translateY: valore.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }, style]}>
      {children}
    </Animated.View>
  );
}

/** Il tasto destro sul computer: si mette il ref sull'elemento. Sul telefono fa lo stesso onLongPress. */
export function useTastoDestro(azione: (() => void) | undefined) {
  const nodo = useRef<View>(null);
  const ultima = useRef(azione);
  ultima.current = azione;
  const attivo = azione !== undefined;
  useEffect(() => (attivo ? onRightClick(nodo.current, () => ultima.current?.()) : undefined), [attivo]);
  return nodo;
}

const USCITA_MS = 450; // il tempo della molla

/** Chi non e' piu' fra i mostrati resta montato, chiuso, finche' la sua uscita e' finita. `nuovo` e' chi entra dopo. */
export function useUscite(mostrati: readonly Choice[]): { choice: Choice; aperto: boolean; nuovo: boolean }[] {
  const prima = useRef<readonly Choice[]>([]);
  const [, ridisegna] = useState(0);
  const lista = [...mostrati];
  prima.current.forEach((choice, posto) => {
    if (!lista.some((altro) => sameChoice(altro, choice))) lista.splice(posto, 0, choice);
  });
  const chiave = mostrati.map(({ provider, id }) => `${provider.id} ${id}`).join();
  const nuovo = prima.current.length > 0;
  useEffect(() => {
    prima.current = lista;
    const fine = setTimeout(() => {
      prima.current = mostrati;
      ridisegna((giro) => giro + 1);
    }, USCITA_MS);
    return () => clearTimeout(fine);
    // Solo quando cambia chi si vede: a ogni lettura nuova i numeri cambiano, le righe no.
  }, [chiave]);
  return lista.map((choice) => ({ choice, aperto: mostrati.some((altro) => sameChoice(altro, choice)), nuovo }));
}

/** Si apre e si chiude con la stessa molla: il contenuto resta montato, cosi' anche l'uscita si vede. */
export function Piega({ aperto, nuovo = false, stima = 0, children }: { aperto: boolean; nuovo?: boolean; stima?: number; children: ReactNode }) {
  const [alto, setAlto] = useState(stima);
  const valore = useMolla(aperto ? 1 : 0, aperto && !nuovo ? 1 : 0);
  return (
    <Animated.View
      accessibilityElementsHidden={!aperto}
      importantForAccessibility={aperto ? "auto" : "no-hide-descendants"}
      aria-hidden={!aperto}
      pointerEvents={aperto ? "auto" : "none"}
      style={{ overflow: "hidden", opacity: valore, height: valore.interpolate({ inputRange: [0, 1], outputRange: [0, alto], extrapolate: "clamp" }) }}
    >
      <View onLayout={({ nativeEvent }) => setAlto(nativeEvent.layout.height)} style={{ position: "absolute", left: 0, right: 0, top: 0 }}>
        {children}
      </View>
    </Animated.View>
  );
}

/** Scheda. Il bordo e' un fratello sopra il contenuto, mai sull'elemento che ritaglia: agli angoli verrebbe tagliato. */
export function Scheda({ theme, children, style, radius = 24 }: { theme: Theme; children: ReactNode; style?: StyleProp<ViewStyle>; radius?: number }) {
  return (
    <View>
      <View style={[{ backgroundColor: theme.colors.surface1, overflow: "hidden" }, squircle(radius), style]}>{children}</View>
      <View pointerEvents="none" style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderWidth: 1, borderColor: theme.colors.border, opacity: 0.6 }, squircle(radius)]} />
    </View>
  );
}

export function Pulsante({ theme, label, icon, onPress, busy = false, primary = false }: { theme: Theme; label: string; icon?: Forma; onPress(): void; busy?: boolean; primary?: boolean }) {
  const color = primary ? theme.colors.surface0 : theme.colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={(stato) => {
        const attivo = stato.pressed || (stato as { hovered?: boolean }).hovered || (stato as { focused?: boolean }).focused;
        return [
          { alignSelf: "flex-start", minHeight: 40, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, backgroundColor: primary ? theme.colors.foreground : theme.colors.surface2, opacity: busy ? 0.6 : attivo ? 0.8 : 1, transform: [{ scale: stato.pressed ? 0.97 : 1 }] },
          squircle(12),
          noOutline,
        ];
      }}
    >
      {icon ? <Gira attivo={busy && icon === "refresh"}><Icona name={icon} size={16} color={color} /></Gira> : null}
      <Text style={[text.strong, { color, fontSize: 14 }]}>{label}</Text>
    </Pressable>
  );
}

export function PulsanteIcona({ theme, label, icon, onPress, busy = false }: { theme: Theme; label: string; icon: Forma; onPress(): void; busy?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      hitSlop={4}
      style={(stato) => [
        { width: 40, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: stato.pressed || (stato as { hovered?: boolean }).hovered || (stato as { focused?: boolean }).focused ? theme.colors.surface2 : "transparent" },
        squircle(12),
        noOutline,
      ]}
    >
      <Gira attivo={busy}>
        <Icona name={icon} size={18} color={theme.colors.foregroundMuted} />
      </Gira>
    </Pressable>
  );
}

/** Gira finche' serve, e finisce sempre il giro iniziato. */
function Gira({ attivo, children }: { attivo: boolean; children: ReactNode }) {
  const fermo = useFermo();
  const giro = useRef(new Animated.Value(0)).current;
  const continua = useRef(attivo);
  const inMoto = useRef(false);
  continua.current = attivo && !fermo;
  useEffect(() => {
    const parti = () => {
      inMoto.current = continua.current;
      if (!continua.current) return;
      giro.setValue(0);
      Animated.timing(giro, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== "web" }).start(({ finished }) => {
        if (finished) parti();
        else inMoto.current = false;
      });
    };
    if (!inMoto.current) parti();
  }, [attivo, fermo, giro]);
  return <Animated.View style={{ transform: [{ rotate: giro.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}>{children}</Animated.View>;
}

export function Etichetta({ theme, children, icon }: { theme: Theme; children: string; icon?: Forma }) {
  return (
    <View style={[{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: theme.colors.surface2 }, squircle(8)]}>
      {icon ? <Icona name={icon} size={12} color={theme.colors.foreground} /> : null}
      <Text numberOfLines={1} style={{ color: icon ? theme.colors.foreground : theme.colors.foregroundMuted, fontSize: 12, lineHeight: 16, fontWeight: "600" }}>
        {children}
      </Text>
    </View>
  );
}
