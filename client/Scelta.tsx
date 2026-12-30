import type { PluginPopoverProps } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import { choicesOf } from "../shared/summary";
import { Icona, Logo } from "./icone";
import { choiceName, missingReason, shortValue, useTesti } from "./testi";
import { noOutline, squircle, text, type Theme } from "./ui";
import { useRitmo } from "./useRitmo";

// Il menu della riga: tasto destro sul computer, pressione lunga sul telefono (dove Paseo lo mostra come
// pannello dal basso). Sceglie la stessa cosa della pagina, con lo stesso salvataggio.
function Voce({ theme, name, value, checked, tall, onPress }: { theme: Theme; name: string; value?: string; checked?: boolean; tall: boolean; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole={checked === undefined ? "button" : "radio"}
      accessibilityState={checked === undefined ? {} : { checked }}
      accessibilityLabel={value ? `${name}, ${value}` : name}
      onPress={onPress}
      style={(stato) => [
        { minHeight: tall ? 44 : 32, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, backgroundColor: stato.pressed || (stato as { hovered?: boolean }).hovered || (stato as { focused?: boolean }).focused ? theme.colors.surface2 : "transparent" },
        squircle(8),
        noOutline,
      ]}
    >
      {checked === undefined ? null : <View style={{ width: 16 }}>{checked ? <Icona name="check" size={16} color={theme.colors.foreground} /> : null}</View>}
      <Text numberOfLines={1} style={[text.small, { flex: 1, color: theme.colors.foreground, fontWeight: checked ? "600" : "400" }]}>
        {name}
      </Text>
      {value ? <Text style={[text.small, { color: theme.colors.foregroundMuted, fontVariant: ["tabular-nums"] }]}>{value}</Text> : null}
    </Pressable>
  );
}

export function Scelta({ theme, layout, close, openScreen }: PluginPopoverProps) {
  const { t, locale } = useTesti();
  const { usage, unreachable, choice, choose, now } = useRitmo();
  const providers = (usage?.providers ?? []).filter((provider) => choicesOf(provider).length > 0);
  return (
    <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 8, gap: 8 }}>
      <Text style={[text.strong, { color: theme.colors.foreground, paddingHorizontal: 8, paddingTop: 8 }]}>{t("footer.choose")}</Text>
      {providers.length === 0 ? <Text style={[text.small, { color: theme.colors.foregroundMuted, paddingHorizontal: 8 }]}>{missingReason(usage, unreachable, null, t)}</Text> : null}
      {providers.map((provider) => (
        <View key={provider.id} accessibilityRole="radiogroup">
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
              checked={choice?.provider.id === provider.id && choice.id === option.id}
              onPress={() => {
                choose(option);
                close();
              }}
            />
          ))}
        </View>
      ))}
      <View style={{ height: 1, marginHorizontal: 8, backgroundColor: theme.colors.border }} />
      <Voce
        theme={theme}
        tall={layout.compact}
        name={t("actions.details")}
        onPress={() => {
          close();
          openScreen({ screenId: "ritmo" });
        }}
      />
    </ScrollView>
  );
}
