import type { PluginPopoverProps } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { choicesOf, includesChoice, type Choice } from "../shared/summary";
import { Icona, Logo } from "./icone";
import { choiceName, missingReason, shortValue, useTesti } from "./testi";
import { noOutline, squircle, text, useTastoDestro, type Theme } from "./ui";
import { useRitmo } from "./useRitmo";

// Il menu della riga: tasto destro sul computer, pressione lunga sul telefono (dove Paseo lo mostra come
// pannello dal basso). Fissa le stesse cose della pagina, con lo stesso salvataggio. Resta aperto mentre si scelgono.
function Voce({
  theme,
  name,
  value,
  checked,
  dimmed = false,
  tall,
  onPress,
  onOnly,
}: {
  theme: Theme;
  name: string;
  value?: string;
  checked?: boolean;
  dimmed?: boolean;
  tall: boolean;
  onPress(): void;
  onOnly?: () => void;
}) {
  const nodo = useTastoDestro(onOnly);
  return (
    <Pressable
      ref={nodo}
      accessibilityRole={checked === undefined ? "button" : "checkbox"}
      accessibilityState={checked === undefined ? {} : { checked }}
      accessibilityLabel={value ? `${name}, ${value}` : name}
      onPress={onPress}
      onLongPress={onOnly}
      style={(stato) => [
        { minHeight: tall ? 44 : 32, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, backgroundColor: stato.pressed || (stato as { hovered?: boolean }).hovered || (stato as { focused?: boolean }).focused ? theme.colors.surface2 : "transparent" },
        squircle(8),
        noOutline,
      ]}
    >
      {checked === undefined ? null : (
        <View style={{ width: 16, opacity: dimmed ? 0.4 : 1 }}>{checked || dimmed ? <Icona name="check" size={16} color={theme.colors.foreground} /> : null}</View>
      )}
      <Text numberOfLines={1} style={[text.small, { flex: 1, color: theme.colors.foreground, fontWeight: checked ? "600" : "400" }]}>
        {name}
      </Text>
      {value ? <Text style={[text.small, { color: theme.colors.foregroundMuted, fontVariant: ["tabular-nums"] }]}>{value}</Text> : null}
    </Pressable>
  );
}

/** `riga` e' il limite su cui si e' premuto: in cima al menu c'e' "Solo questo". */
export function Scelta({ theme, layout, close, openScreen, riga }: PluginPopoverProps & { riga: Choice | null }) {
  const { t, locale } = useTesti();
  const { usage, unreachable, shown, pinned, solo, toggle, only, showAll, now } = useRitmo();
  const providers = (usage?.providers ?? []).filter((provider) => choicesOf(provider).length > 0);
  const linea = <View style={{ height: 1, marginHorizontal: 8, backgroundColor: theme.colors.border }} />;
  const chiudi = (azione: () => void) => () => {
    azione();
    close();
  };
  // La voce in cima si decide quando il menu si apre: se comparisse dopo un tocco, le altre scenderebbero di una
  // riga sotto il puntatore e il tocco seguente prenderebbe quella sbagliata.
  const [prima] = useState(solo ? "tutti" : riga && pinned.length > 1 ? "solo" : null);
  const cima = prima === "tutti" ? (
    <Voce theme={theme} tall={layout.compact} name={t("footer.all")} onPress={chiudi(showAll)} />
  ) : riga && prima === "solo" ? (
    <Voce theme={theme} tall={layout.compact} name={t("footer.only", { label: `${riga.provider.name}, ${choiceName(riga, t)}` })} onPress={chiudi(() => only(riga))} />
  ) : null;
  return (
    <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 8, gap: 8 }}>
      {cima}
      {cima ? linea : null}
      <View style={{ paddingHorizontal: 8, paddingTop: 8, gap: 4 }}>
        <Text style={[text.strong, { color: theme.colors.foreground }]}>{t("footer.choose")}</Text>
        <Text style={[text.small, { color: theme.colors.foregroundMuted }]}>{providers.length === 0 ? missingReason(usage, unreachable, null, t) : t("footer.menuHint")}</Text>
      </View>
      {providers.map((provider) => (
        <View key={provider.id}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
            <Logo svg={provider.iconSvg} size={16} color={theme.colors.foregroundMuted} />
            <Text numberOfLines={1} style={{ flex: 1, color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 16, fontWeight: "600" }}>
              {provider.name}
            </Text>
          </View>
          {choicesOf(provider).map((option) => (
            <Voce
              key={option.id}
              theme={theme}
              tall={layout.compact}
              name={choiceName(option, t)}
              value={shortValue(option, now, locale)?.value ?? t("common.noData")}
              checked={includesChoice(shown, option)}
              dimmed={solo && includesChoice(pinned, option) && !includesChoice(shown, option)}
              onPress={() => toggle(option)}
              onOnly={chiudi(() => only(option))}
            />
          ))}
        </View>
      ))}
      {linea}
      <Voce theme={theme} tall={layout.compact} name={t("actions.details")} onPress={chiudi(() => openScreen({ screenId: "ritmo" }))} />
    </ScrollView>
  );
}
