import type { PluginPopoverProps, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { RitmoUsage } from "../shared/contract";
import { choicesOf, includesChoice, readBalance, readWindow, type Choice } from "../shared/summary";
import { Logo } from "./icone";
import { PaceBar } from "./PaceBar";
import { SidebarRow, useMisura } from "./posto";
import { Scelta } from "./Scelta";
import { choiceName, clockOf, missingReason, shortValue, useTesti, type T } from "./testi";
import { noOutline, Piega, squircle, useTastoDestro, useUscite, type Theme } from "./ui";
import { useRitmo, useRitmoRefresh } from "./useRitmo";

// In fondo alla sidebar, una riga compatta per ogni limite fissato: logo, barra del RIMANENTE con la lineetta del
// ritmo, percentuale e tempo al rinnovo (es. "63% 1h 18m"). Il tocco sulla scritta alterna tempo che manca e orario,
// il tocco su icona e barra apre la pagina, tasto destro o pressione lunga aprono il menu dei fissati.
// Senza un numero al posto della barra c'e' il motivo.
// Misure dalla scala 4/8/12/16. Non usa SidebarRow da sola: il suo "trailing" non si allarga, quindi la barra
// restava corta e il testo usciva dal bordo destro (screenshot dell'utente del 15 novembre 2026).
const ICON_SIZE = 20; // stessa misura delle icone delle altre righe della sidebar
const TAP_TARGET = 44;
const PIU_RIGHE = 36; // sul computer, con piu' righe una sotto l'altra
const SCRITTA = 96; // con piu' righe le barre finiscono tutte nello stesso punto

type Stato = { usage: RitmoUsage | null; unreachable: boolean; now: number; showClock: boolean; t: T; locale: string };

/** Tutto cio' che una riga dice di un limite, uguale nella barra e nel pannello di Gestore plugin. */
function leggi(choice: Choice | null, { usage, unreachable, now, showClock, t, locale }: Stato) {
  const reading = choice ? (choice.kind === "window" ? readWindow(choice.window, now) : readBalance(choice.balance)) : null;
  // Con la lettura spenta il numero resterebbe fermo per sempre: si dice quello, non un dato vecchio.
  const short = choice && usage?.error?.code !== "usage_off" ? shortValue(choice, now, locale) : null;
  const reason = short ? null : missingReason(usage, unreachable, choice, t);
  const resetsAt = choice?.kind === "window" ? choice.window.resetsAt : null;
  const detail = showClock && resetsAt ? t("footer.atTime", { time: clockOf(resetsAt, locale, now) }) : (short?.note ?? "");
  const provider = choice ? `${choice.provider.name}, ${choiceName(choice, t)}` : t("footer.title");
  return { reading, short, reason, detail, label: t("footer.label", { provider, remaining: reason ?? `${short?.value ?? ""} ${detail}`.trim() }) };
}

function Riga({ choice, nome, stato, theme, alto, inFila, onOpen, onMenu, onClock }: { choice: Choice | null; nome: string | null; stato: Stato; theme: Theme; alto: number; inFila: boolean; onOpen(): void; onMenu(): void; onClock(): void }) {
  const { t, showClock } = stato;
  const { reading, short, reason, detail, label } = leggi(choice, stato);
  const nodo = useTastoDestro(onMenu);
  const evidenza = (premuto: { pressed: boolean }) =>
    premuto.pressed || (premuto as { hovered?: boolean }).hovered || (premuto as { focused?: boolean }).focused ? theme.colors.surface2 : "transparent";
  return (
    <View ref={nodo} style={{ flexDirection: "row", alignItems: "center", alignSelf: "stretch", paddingHorizontal: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={t("footer.choose")}
        onPress={onOpen}
        onLongPress={onMenu}
        style={(premuto) => [
          { flex: 1, flexDirection: "row", alignItems: "center", minHeight: alto, gap: 12, paddingHorizontal: 8, backgroundColor: evidenza(premuto) },
          squircle(12),
          noOutline,
        ]}
      >
        <Logo svg={choice?.provider.iconSvg} size={ICON_SIZE} color={theme.colors.foregroundMuted} />
        {!reason && reading?.color ? (
          <View style={{ flex: 1, gap: 4 }}>
            {nome ? (
              <Text numberOfLines={1} style={{ fontSize: 11, lineHeight: 12, color: theme.colors.foregroundMuted }}>
                {nome}
              </Text>
            ) : null}
            <View style={{ flexDirection: "row" }}>
              <PaceBar reading={reading} theme={theme} />
            </View>
          </View>
        ) : (
          // Il motivo se manca il numero. Un saldo senza un totale non ha una barra: si vede il suo nome.
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, lineHeight: 20, color: theme.colors.foregroundMuted }}>
            {reason ?? (choice ? choiceName(choice, t) : "")}
          </Text>
        )}
      </Pressable>
      {short ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showClock ? t("footer.showRemaining") : t("footer.showClock")}
          onPress={onClock}
          onLongPress={onMenu}
          style={(premuto) => [{ minHeight: alto, minWidth: inFila ? SCRITTA + 16 : 0, justifyContent: "center", paddingHorizontal: 8, backgroundColor: evidenza(premuto) }, squircle(12), noOutline]}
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

export function RitmoFooterItem({ theme, layout, openScreen, openPopover }: PluginSidebarItemProps) {
  const { t, locale } = useTesti();
  const { usage, unreachable, shown, pinned, solo, toggle, only, showAll, now } = useRitmo();
  const { refreshIfOld } = useRitmoRefresh();
  const [showClock, setShowClock] = useState(false);
  const daSola = useMisura() === "riga";
  const righe = useUscite(shown);
  const stato: Stato = { usage, unreachable, now, showClock, t, locale };

  const apri = () => {
    openScreen({ screenId: "ritmo" });
    refreshIfOld();
  };

  // Dentro il pannello di Gestore plugin: la tessera si svuota come la barra, con lo stesso colore, e le scelte
  // stanno nel suo menu del tasto destro. I nomi delle voci devono essere diversi fra loro.
  if (!daSola) {
    const prima = shown[0] ?? null;
    const { reading, short, reason, detail, label } = leggi(prima, stato);
    const nome = (option: Choice) => `${option.provider.name}, ${choiceName(option, t)}`;
    return (
      <SidebarRow
        icon={prima?.provider.iconSvg ? { svg: prima.provider.iconSvg } : "Gauge"}
        label={label}
        onPress={apri}
        valore={short?.value}
        nota={reason ?? detail}
        {...(short && reading?.color && reading.remainingPct !== null ? { livello: reading.remainingPct / 100, colore: reading.color } : {})}
        menu={{
          titolo: t("footer.choose"),
          voci: [
            ...(solo ? [{ nome: t("footer.all"), icona: "Pin", onPress: showAll }] : []),
            ...(!solo && pinned.length > 1 ? pinned.map((option) => ({ nome: t("footer.only", { label: nome(option) }), icona: "Pin", onPress: () => only(option) })) : []),
            ...(usage?.providers ?? []).flatMap((item) =>
              choicesOf(item).map((option) => ({ nome: nome(option), icona: "Gauge", segno: includesChoice(shown, option), onPress: () => toggle(option) })),
            ),
          ],
        }}
        scheda={
          <View style={{ gap: 12 }}>
            {shown.map((option) => {
              const { reading: lettura, short: numero, reason: motivo } = leggi(option, stato);
              return (
                <View key={`${option.provider.id} ${option.id}`} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  {shown.length > 1 ? <Logo svg={option.provider.iconSvg} size={16} color={theme.colors.foregroundMuted} /> : null}
                  <PaceBar reading={numero ? lettura : null} theme={theme} />
                  {shown.length > 1 ? <Text style={{ fontSize: 14, lineHeight: 20, fontVariant: ["tabular-nums"], color: theme.colors.foreground }}>{numero?.value ?? motivo}</Text> : null}
                </View>
              );
            })}
          </View>
        }
      />
    );
  }

  const inFila = shown.length > 1;
  const alto = layout.compact || pinned.length < 2 ? TAP_TARGET : PIU_RIGHE;
  // Due limiti dello stesso account hanno lo stesso logo: sopra la barra si scrive quale dei due e'.
  const doppio = ({ provider }: Choice) => shown.filter((altro) => altro.provider.id === provider.id).length > 1;
  const riga = (choice: Choice | null) => (
    <Riga
      choice={choice}
      nome={choice && doppio(choice) ? choiceName(choice, t) : null}
      stato={stato}
      theme={theme}
      alto={alto}
      inFila={inFila}
      onOpen={apri}
      onMenu={() => openPopover((props: PluginPopoverProps) => <Scelta {...props} riga={choice} />)}
      onClock={() => setShowClock((value) => !value)}
    />
  );
  if (righe.length === 0) return riga(null);
  return (
    <View style={{ alignSelf: "stretch" }}>
      {righe.map(({ choice, aperto, nuovo }) => (
        <Piega key={`${choice.provider.id} ${choice.id}`} aperto={aperto} nuovo={nuovo} stima={alto}>
          {riga(choice)}
        </Piega>
      ))}
    </View>
  );
}
