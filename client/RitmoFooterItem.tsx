import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { choicesOf, readBalance, readWindow } from "../shared/summary";
import { Logo } from "./icone";
import { PaceBar } from "./PaceBar";
import { SidebarRow, useMisura } from "./posto";
import { Scelta } from "./Scelta";
import { choiceName, clockOf, missingReason, shortValue, useTesti } from "./testi";
import { noOutline, squircle } from "./ui";
import { useRitmo, useRitmoRefresh } from "./useRitmo";
import { onRightClick } from "./web";

// Riga compatta in fondo alla sidebar: logo, barra del RIMANENTE con la lineetta del ritmo, percentuale e tempo
// al rinnovo (es. "63% 1h 18m"). Il tocco sulla scritta alterna tempo che manca e orario, il tocco su icona e
// barra apre la pagina, tasto destro o pressione lunga aprono la scelta di cosa mostrare.
// Senza un numero al posto della barra c'e' il motivo.
// Misure dalla scala 4/8/12/16. Non usa SidebarRow da sola: il suo "trailing" non si allarga, quindi la barra
// restava corta e il testo usciva dal bordo destro (screenshot dell'utente del 15 novembre 2026).
const ICON_SIZE = 20; // stessa misura delle icone delle altre righe della sidebar
const TAP_TARGET = 44;

export function RitmoFooterItem({ theme, openScreen, openPopover }: PluginSidebarItemProps) {
  const { t, locale } = useTesti();
  const { usage, unreachable, choice, choose, now } = useRitmo();
  const { refreshIfOld } = useRitmoRefresh();
  const [showClock, setShowClock] = useState(false);
  const misura = useMisura();
  const row = useRef<View>(null);

  const reading = choice ? (choice.kind === "window" ? readWindow(choice.window, now) : readBalance(choice.balance)) : null;
  // Con la lettura spenta il numero resterebbe fermo per sempre: si dice quello, non un dato vecchio.
  const short = choice && usage?.error?.code !== "usage_off" ? shortValue(choice, now, locale) : null;
  const reason = short ? null : missingReason(usage, unreachable, choice, t);
  const provider = choice?.provider ?? null;
  const resetsAt = choice?.kind === "window" ? choice.window.resetsAt : null;
  const detail = showClock && resetsAt ? t("footer.atTime", { time: clockOf(resetsAt, locale, now) }) : (short?.note ?? "");
  const label = t("footer.label", { provider: provider?.name ?? t("footer.title"), remaining: reason ?? `${short?.value ?? ""} ${detail}`.trim() });

  const apri = () => {
    openScreen({ screenId: "ritmo" });
    refreshIfOld();
  };
  const scegli = () => openPopover(Scelta);
  const daSola = misura === "riga";
  const ultimaScelta = useRef(scegli);
  ultimaScelta.current = scegli;
  useEffect(() => (daSola ? onRightClick(row.current, () => ultimaScelta.current()) : undefined), [daSola]);

  // Dentro il pannello di Gestore plugin: la tessera si svuota come la barra, con lo stesso colore, e le scelte
  // stanno nel suo menu del tasto destro. I nomi delle voci devono essere diversi fra loro.
  if (!daSola) {
    return (
      <SidebarRow
        icon={provider?.iconSvg ? { svg: provider.iconSvg } : "Gauge"}
        label={label}
        onPress={apri}
        valore={short?.value}
        nota={reason ?? detail}
        {...(short && reading?.color && reading.remainingPct !== null ? { livello: reading.remainingPct / 100, colore: reading.color } : {})}
        menu={{
          titolo: t("footer.choose"),
          voci: (usage?.providers ?? []).flatMap((item) =>
            choicesOf(item).map((option) => ({
              nome: `${item.name}, ${choiceName(option, t)}`,
              icona: "Gauge",
              segno: provider?.id === item.id && choice?.id === option.id,
              onPress: () => choose(option),
            })),
          ),
        }}
        scheda={
          <View style={{ flexDirection: "row" }}>
            <PaceBar reading={short ? reading : null} theme={theme} />
          </View>
        }
      />
    );
  }

  const evidenza = (stato: { pressed: boolean }) =>
    stato.pressed || (stato as { hovered?: boolean }).hovered || (stato as { focused?: boolean }).focused ? theme.colors.surface2 : "transparent";

  return (
    <View ref={row} style={{ flexDirection: "row", alignItems: "center", alignSelf: "stretch", paddingHorizontal: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={t("footer.choose")}
        onPress={apri}
        onLongPress={scegli}
        style={(stato) => [
          { flex: 1, flexDirection: "row", alignItems: "center", minHeight: TAP_TARGET, gap: 12, paddingHorizontal: 8, backgroundColor: evidenza(stato) },
          squircle(12),
          noOutline,
        ]}
      >
        <Logo svg={provider?.iconSvg} size={ICON_SIZE} color={theme.colors.foregroundMuted} />
        {reason ? (
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, lineHeight: 20, color: theme.colors.foregroundMuted }}>
            {reason}
          </Text>
        ) : reading?.color ? (
          <PaceBar reading={reading} theme={theme} />
        ) : (
          // Un saldo senza un totale non ha una barra: si vede il suo nome.
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, lineHeight: 20, color: theme.colors.foregroundMuted }}>
            {choice ? choiceName(choice, t) : ""}
          </Text>
        )}
      </Pressable>
      {short ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showClock ? t("footer.showRemaining") : t("footer.showClock")}
          onPress={() => setShowClock((value) => !value)}
          onLongPress={scegli}
          style={(stato) => [{ minHeight: TAP_TARGET, justifyContent: "center", paddingHorizontal: 8, backgroundColor: evidenza(stato) }, squircle(12), noOutline]}
        >
          <Text numberOfLines={1} style={{ textAlign: "right", fontSize: 16, lineHeight: 24, fontVariant: ["tabular-nums"], color: theme.colors.foreground }}>
            {short.value}
            {detail ? <Text style={{ color: theme.colors.foregroundMuted }}>{` ${detail}`}</Text> : null}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
