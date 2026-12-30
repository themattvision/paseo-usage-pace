import { Pressable, Text, View } from "react-native";
import type { ProviderProblem, ProviderUsage } from "../shared/contract";
import { formatRemaining } from "../shared/pace";
import { choicesOf, includesChoice, readBalance, readWindow, type Choice, type Reading } from "../shared/summary";
import { Icona, Logo } from "./icone";
import { PaceBar } from "./PaceBar";
import { amountOf, choiceName, clockOf, useTesti, type T } from "./testi";
import { Etichetta, noOutline, Pulsante, PulsanteIcona, Scheda, squircle, text, useTastoDestro, type Theme } from "./ui";

/** Il ritmo in una frase, con un pallino del colore della barra. */
// Fino a tre punti di scarto e' in pari: dire "oltre il ritmo" con il pallino ancora verde si contraddice.
const IN_PARI = 3;

export function Ritmo({ reading, theme }: { reading: Reading; theme: Theme }) {
  const { t } = useTesti();
  const diff = reading.diffPct === null ? null : Math.round(reading.diffPct);
  const frase =
    reading.usedPct !== null && reading.usedPct >= 100
      ? t("card.usedUp")
      : diff === null
        ? null
        : Math.abs(diff) <= IN_PARI
          ? t("card.onPace")
          : diff < 0
            ? t("card.aheadOfPace", { percent: -diff })
            : t("card.behindPace", { percent: diff });
  if (!frase || !reading.color) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: reading.color }} />
      <Text style={[text.small, { color: theme.colors.foreground, fontWeight: "600", flexShrink: 1 }]}>{frase}</Text>
    </View>
  );
}

export function resetLine(choice: Choice, reading: Reading, t: T, locale: string, now: number): string | null {
  if (choice.kind === "balance") return null;
  if (reading.renewed) return t("card.renewed");
  const { resetsAt } = choice.window;
  return resetsAt ? t("card.resetIn", { remaining: formatRemaining(resetsAt, now), clock: clockOf(resetsAt, locale, now) }) : t("card.resetUnknown");
}

/** Un limite o un saldo. Toccarlo lo fissa o lo toglie, col tasto destro o tenendolo premuto si vede solo lui. */
function Limite({ choice, selected, onSelect, onOnly, theme, now }: { choice: Choice; selected: boolean; onSelect(): void; onOnly(): void; theme: Theme; now: number }) {
  const { t, locale } = useTesti();
  const reading = choice.kind === "window" ? readWindow(choice.window, now) : readBalance(choice.balance);
  const name = choiceName(choice, t);
  const value =
    choice.kind === "balance"
      ? amountOf(choice.balance, t, locale)
      : reading.remainingPct === null
        ? t("common.noData")
        : t("common.remaining", { percent: Math.round(reading.remainingPct) });
  const reset = resetLine(choice, reading, t, locale, now);
  const nodo = useTastoDestro(onOnly);
  return (
    <Pressable
      ref={nodo}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${name}, ${value}. ${t(selected ? "card.shown" : "card.show", { label: name })}`}
      onPress={onSelect}
      onLongPress={onOnly}
      style={(stato) => {
        const sopra = stato.pressed || (stato as { hovered?: boolean }).hovered || (stato as { focused?: boolean }).focused;
        return [{ padding: 12, gap: 8, backgroundColor: selected || sopra ? theme.colors.surface2 : "transparent" }, squircle(16), noOutline];
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text numberOfLines={2} style={[text.strong, { flex: 1, color: theme.colors.foreground }]}>
          {name}
        </Text>
        <Text style={[text.strong, { color: value === t("common.noData") ? theme.colors.foregroundMuted : theme.colors.foreground, fontVariant: ["tabular-nums"] }]}>{value}</Text>
        <View style={{ opacity: selected ? 1 : 0.5 }}>
          <Icona name="pin" size={16} color={selected ? theme.colors.foreground : theme.colors.foregroundMuted} />
        </View>
      </View>
      {choice.kind === "window" || reading.color ? (
        <View style={{ flexDirection: "row", paddingVertical: 4 }}>
          <PaceBar reading={reading} theme={theme} />
        </View>
      ) : null}
      <Ritmo reading={reading} theme={theme} />
      {reset ? <Text style={[text.small, { color: theme.colors.foregroundMuted }]}>{reset}</Text> : null}
    </Pressable>
  );
}

const PROBLEM_KEY = {
  rate_limited: "problem.rate_limited",
  expired: "problem.expired",
  rejected: "problem.rejected",
  no_quota: "problem.no_quota",
  unavailable: "problem.unavailable",
  read_failed: "problem.read_failed",
  not_checked: "problem.not_checked",
} as const satisfies Record<ProviderProblem, string>;

const LIVE_MS = 10 * 60 * 1000;

export function AccountCard({
  provider,
  shown,
  onSelect,
  onOnly,
  onRefresh,
  refreshing,
  showAccount,
  theme,
  now,
}: {
  provider: ProviderUsage;
  shown: readonly Choice[];
  onSelect(choice: Choice): void;
  onOnly(choice: Choice): void;
  onRefresh(): void;
  refreshing: boolean;
  showAccount: boolean;
  theme: Theme;
  now: number;
}) {
  const { t, locale } = useTesti();
  const choices = choicesOf(provider);
  const muted = [text.small, { color: theme.colors.foregroundMuted }];
  const waiting = provider.retryAt !== null && Date.parse(provider.retryAt) > now;
  const old = provider.readAt !== null && (provider.showingLastReading || provider.manual || now - Date.parse(provider.readAt) > LIVE_MS);
  return (
    <Scheda theme={theme} style={{ padding: 12, gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 12, minHeight: 40 }}>
        <Logo svg={provider.iconSvg} size={24} color={theme.colors.foreground} />
        <View style={{ flexShrink: 1 }}>
          <Text numberOfLines={1} style={[text.title, { color: theme.colors.foreground }]}>
            {provider.name}
          </Text>
          {showAccount && provider.account ? (
            <Text numberOfLines={1} style={muted}>
              {provider.account}
            </Text>
          ) : null}
        </View>
        {provider.plan ? <Etichetta theme={theme}>{provider.plan.charAt(0).toUpperCase() + provider.plan.slice(1)}</Etichetta> : null}
        <View style={{ marginLeft: "auto" }}>
          <PulsanteIcona theme={theme} icon="refresh" label={t("actions.refreshOne", { provider: provider.name })} busy={refreshing || waiting} onPress={onRefresh} />
        </View>
      </View>
      {provider.problem ? (
        <View style={{ paddingHorizontal: 12, paddingVertical: 8, gap: 12 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {provider.problem === "not_checked" ? null : (
              <View style={{ height: 20, justifyContent: "center" }}>
                <Icona name="alert" size={16} color={theme.colors.statusWarning} />
              </View>
            )}
            <Text style={[text.body, { flex: 1, color: theme.colors.foreground }]}>
              {t(PROBLEM_KEY[provider.problem], { provider: provider.name })}
              {waiting && provider.retryAt ? ` ${t("problem.retryAt", { time: clockOf(provider.retryAt, locale, now) })}` : ""}
            </Text>
          </View>
          {provider.problem === "not_checked" ? <Pulsante theme={theme} icon="refresh" label={t("actions.readNow")} busy={refreshing} onPress={onRefresh} /> : null}
        </View>
      ) : choices.length === 0 ? (
        <Text style={[muted, { paddingHorizontal: 12, paddingVertical: 8 }]}>{t("card.noLimit")}</Text>
      ) : null}
      <View style={{ gap: 4 }}>
        {choices.map((choice) => (
          <Limite key={choice.id} choice={choice} selected={includesChoice(shown, choice)} onSelect={() => onSelect(choice)} onOnly={() => onOnly(choice)} theme={theme} now={now} />
        ))}
      </View>
      {old || provider.tools.length > 1 ? (
        <View style={{ paddingHorizontal: 12, paddingVertical: 8, gap: 4 }}>
          {provider.tools.length > 1 ? <Text style={muted}>{t("card.usedBy", { tools: provider.tools.join(", ") })}</Text> : null}
          {old && provider.readAt ? (
            <Text style={muted}>
              {t("common.readAt", { time: clockOf(provider.readAt, locale, now) })}
              {provider.manual ? `. ${t("card.manual")}` : ""}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Scheda>
  );
}
