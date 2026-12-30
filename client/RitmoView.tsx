import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import type { OtherTool, ProviderUsage, RitmoError } from "../shared/contract";
import { familyOf, readBalance, readWindow, type Choice } from "../shared/summary";
import { AccountCard, resetLine, Ritmo } from "./AccountCard";
import { Icona, Logo, type Forma } from "./icone";
import { PaceBar } from "./PaceBar";
import { choiceName, plainAmount, useTesti } from "./testi";
import { Appare, Etichetta, noOutline, Piega, Pulsante, Scheda, squircle, text, useMolla, useTastoDestro, useUscite, type Theme } from "./ui";
import { useRitmo, useRitmoRefresh } from "./useRitmo";

// Pagina completa: in alto i limiti fissati in grande, sotto una scheda per ogni account con tutti i suoi limiti
// e saldi, poi gli strumenti attivi che un limite non ce l'hanno. Toccare un limite lo fissa nella barra o lo toglie.
// Tutto il testo viene dalle traduzioni (client/i18n.ts). Il server manda solo codici.
type Props = Pick<PluginScreenProps, "theme" | "layout">;

const MAX_WIDTH = 880;
const TWO_COLUMNS = 640;
const STAGGER_MS = 40;

const ERROR_KEY = {
  usage_off: "error.usage_off",
  not_installed: "error.not_installed",
  unreachable: "error.unreachable",
  timeout: "error.timeout",
  command_failed: "error.command_failed",
  bad_output: "error.bad_output",
} as const satisfies Record<RitmoError["code"], string>;

function Avviso({ theme, icon, title, children, action }: { theme: Theme; icon?: Forma; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Scheda theme={theme} style={{ padding: 24, gap: 16 }}>
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          {icon ? <Icona name={icon} size={24} color={theme.colors.statusWarning} /> : null}
          <Text style={[text.title, { flex: 1, color: theme.colors.foreground }]}>{title}</Text>
        </View>
        <Text style={[text.body, { color: theme.colors.foregroundMuted }]}>{children}</Text>
      </View>
      {action}
    </Scheda>
  );
}

/** Un limite fissato, in grande. Se ce n'e' piu' d'uno ha il pulsante per vedere solo lui. */
function Protagonista({ choice, theme, now, onOnly }: { choice: Choice; theme: Theme; now: number; onOnly?: () => void }) {
  const { t, locale } = useTesti();
  const reading = choice.kind === "window" ? readWindow(choice.window, now) : readBalance(choice.balance);
  const number = choice.kind === "balance" ? plainAmount(choice.balance, locale) : reading.remainingPct === null ? null : `${Math.round(reading.remainingPct)}%`;
  const reset = resetLine(choice, reading, t, locale, now);
  const nodo = useTastoDestro(onOnly);
  return (
    <View ref={nodo} style={{ paddingVertical: 16, gap: 12 }}>
      <View style={{ minHeight: 40, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Logo svg={choice.provider.iconSvg} size={24} color={theme.colors.foreground} />
        <Text numberOfLines={2} style={[text.title, { flex: 1, color: theme.colors.foreground }]}>
          {choice.provider.name}
          <Text style={{ color: theme.colors.foregroundMuted, fontWeight: "500" }}>{`  ${choiceName(choice, t)}`}</Text>
        </Text>
        {onOnly ? <Pulsante theme={theme} label={t("card.only")} onPress={onOnly} /> : null}
      </View>
      <Text style={{ color: number ? theme.colors.foreground : theme.colors.foregroundMuted, fontSize: number ? 48 : 24, lineHeight: number ? 52 : 32, fontWeight: "700", letterSpacing: -1, fontVariant: ["tabular-nums"] }}>
        {number ?? t("common.noData")}
      </Text>
      {choice.kind === "window" || reading.color ? (
        <View style={{ flexDirection: "row", paddingVertical: 4 }}>
          <PaceBar reading={reading} theme={theme} height={16} />
        </View>
      ) : null}
      {reading.color || reset ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 24, rowGap: 8 }}>
          <Ritmo reading={reading} theme={theme} />
          {reset ? <Text style={[text.small, { color: theme.colors.foregroundMuted }]}>{reset}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/** Quello che si vede nella barra, nello stesso ordine. */
function NellaBarra({ shown, solo, only, showAll, theme, now, compact }: { shown: readonly Choice[]; solo: boolean; only(choice: Choice): void; showAll(): void; theme: Theme; now: number; compact: boolean }) {
  const { t } = useTesti();
  const righe = useUscite(shown);
  return (
    <Scheda theme={theme} radius={32} style={{ paddingHorizontal: compact ? 24 : 32, paddingTop: compact ? 16 : 24, paddingBottom: compact ? 8 : 16 }}>
      <View style={{ minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <Etichetta theme={theme} icon="pin">
          {t("card.inBar")}
        </Etichetta>
        {solo ? <Pulsante theme={theme} label={t("footer.all")} onPress={showAll} /> : null}
      </View>
      {righe.map(({ choice, aperto, nuovo }) => (
        <Piega key={`${choice.provider.id} ${choice.id}`} aperto={aperto} nuovo={nuovo}>
          <Protagonista choice={choice} theme={theme} now={now} {...(shown.length > 1 ? { onOnly: () => only(choice) } : {})} />
        </Piega>
      ))}
    </Scheda>
  );
}

function Altri({ tools, theme }: { tools: readonly OtherTool[]; theme: Theme }) {
  const { t } = useTesti();
  return (
    <Scheda theme={theme} style={{ padding: 24, gap: 16 }}>
      <Text style={[text.title, { color: theme.colors.foreground }]}>{t("others.title")}</Text>
      {tools.map((tool) => (
        <View key={tool.id} style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ height: 20, justifyContent: "center" }}>
            <Logo svg={tool.iconSvg} size={20} color={theme.colors.foregroundMuted} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[text.strong, { color: theme.colors.foreground }]}>{tool.name}</Text>
            <Text style={[text.small, { color: theme.colors.foregroundMuted }]}>{t(`others.${tool.reason}`)}</Text>
          </View>
        </View>
      ))}
    </Scheda>
  );
}

function Spiegazione({ theme }: { theme: Theme }) {
  const { t } = useTesti();
  const [aperta, setAperta] = useState(false);
  const giro = useMolla(aperta ? 1 : 0);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: aperta }}
        onPress={() => setAperta((valore) => !valore)}
        style={(stato) => [
          { alignSelf: "flex-start", minHeight: 40, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, backgroundColor: stato.pressed || (stato as { hovered?: boolean }).hovered || (stato as { focused?: boolean }).focused ? theme.colors.surface1 : "transparent" },
          squircle(12),
          noOutline,
        ]}
      >
        <Text style={[text.strong, { color: theme.colors.foregroundMuted, fontSize: 14 }]}>{t("explain.title")}</Text>
        <Animated.View style={{ transform: [{ rotate: giro.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }] }}>
          <Icona name="chevron" size={16} color={theme.colors.foregroundMuted} />
        </Animated.View>
      </Pressable>
      <Piega aperto={aperta}>
        <View style={{ paddingHorizontal: 12, paddingVertical: 8, gap: 12, maxWidth: 640 }}>
          <Text style={[text.body, { color: theme.colors.foregroundMuted }]}>{t("explain.bar")}</Text>
          <Text style={[text.body, { color: theme.colors.foregroundMuted }]}>{t("explain.choose")}</Text>
          <Text style={[text.body, { color: theme.colors.foregroundMuted }]}>{t("footer.chooseHint")}</Text>
        </View>
      </Piega>
    </View>
  );
}

/** Ogni scheda va nella colonna piu' corta, cosi' non restano buchi. L'ordine lo decide il server. */
function inColonne(providers: readonly ProviderUsage[], colonne: number): ProviderUsage[][] {
  const esito = Array.from({ length: colonne }, () => ({ alto: 0, schede: [] as ProviderUsage[] }));
  for (const provider of providers) {
    const corta = esito.reduce((a, b) => (b.alto < a.alto ? b : a));
    corta.schede.push(provider);
    corta.alto += 2 + provider.windows.length * 3 + provider.balances.length + (provider.problem ? 2 : 0);
  }
  return esito.map(({ schede }) => schede);
}

export function RitmoView({ theme, layout, embedded = false }: Props & { embedded?: boolean }) {
  const { t } = useTesti();
  const { usage, pending, unreachable, shown, solo, toggle, only, showAll, configError, now } = useRitmo();
  const { refresh, refreshIfOld, refreshing, enable, enabling } = useRitmoRefresh();
  const [width, setWidth] = useState(0);

  // Aprire la pagina e' chiedere il dato vero: si rilegge una volta, solo se quello che c'e' non e' recente.
  const chiesto = useRef(false);
  useEffect(() => {
    if (chiesto.current || !usage) return;
    chiesto.current = true;
    refreshIfOld();
  }, [usage, refreshIfOld]);

  const providers = usage?.providers ?? [];
  const code = usage?.error?.code ?? null;
  const spenta = code === "usage_off";
  const families = providers.map(({ id }) => familyOf(id));
  const colonne = inColonne(providers, width >= TWO_COLUMNS ? 2 : 1);

  const minuti = usage ? Math.max(0, Math.floor((now - Date.parse(usage.fetchedAt)) / 60_000)) : 0;
  const stato = refreshing || pending ? t("common.updating") : minuti === 0 ? t("common.updatedJustNow") : t("common.updatedMinutesAgo", { minutes: minuti });
  const riprova = <Pulsante theme={theme} primary icon="refresh" label={t("common.retry")} busy={refreshing} onPress={() => refresh()} />;
  const coda = providers.length > 0 ? ` ${t("state.lastNumbers")}` : "";

  let avviso: ReactNode = null;
  if (unreachable) {
    avviso = (
      <Avviso theme={theme} icon="alert" title={t("state.errorTitle")} action={riprova}>
        {t("error.host") + coda}
      </Avviso>
    );
  } else if (spenta) {
    avviso = (
      <Avviso theme={theme} icon="power" title={t("state.offTitle")} action={<Pulsante theme={theme} primary icon="power" label={t("actions.turnOn")} busy={enabling} onPress={enable} />}>
        {t("error.usage_off") + coda}
      </Avviso>
    );
  } else if (code) {
    avviso = (
      <Avviso theme={theme} icon="alert" title={t("state.errorTitle")} action={riprova}>
        {t(ERROR_KEY[code]) + coda}
      </Avviso>
    );
  } else if (pending) {
    avviso = (
      <Avviso theme={theme} title={t("state.loadingTitle")}>
        {t("state.loadingText")}
      </Avviso>
    );
  } else if (providers.length === 0) {
    avviso = (
      <Avviso theme={theme} title={t("state.emptyTitle")} action={riprova}>
        {t("state.emptyText")}
      </Avviso>
    );
  }

  const body = (
    <View onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)} style={{ width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center", gap: 16 }}>
      {avviso ? null : (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
          <Text style={[text.small, { flex: 1, color: theme.colors.foregroundMuted }]}>{stato}</Text>
          <Pulsante theme={theme} icon="refresh" label={t("actions.refresh")} busy={refreshing} onPress={() => refresh()} />
        </View>
      )}
      {avviso ? <Appare key={code ?? (unreachable ? "host" : "vuoto")}>{avviso}</Appare> : null}
      {configError ? <Text style={[text.small, { color: theme.colors.statusDanger }]}>{t(`config.${configError}`)}</Text> : null}
      {shown.length > 0 ? (
        <Appare>
          <NellaBarra shown={shown} solo={solo} only={only} showAll={showAll} theme={theme} now={now} compact={layout.compact || embedded} />
        </Appare>
      ) : null}
      {width > 0 && providers.length > 0 ? (
        <View style={{ flexDirection: "row", gap: 16, alignItems: "flex-start" }}>
          {colonne.map((schede, colonna) => (
            <View key={colonna} style={{ flex: 1, minWidth: 0, gap: 16 }}>
              {schede.map((provider, riga) => (
                <Appare key={provider.id} ritardo={(riga * 2 + colonna + 1) * STAGGER_MS}>
                  <AccountCard
                    provider={provider}
                    shown={shown}
                    onSelect={toggle}
                    onOnly={only}
                    onRefresh={() => refresh(provider.id)}
                    refreshing={refreshing}
                    showAccount={families.filter((family) => family === familyOf(provider.id)).length > 1}
                    theme={theme}
                    now={now}
                  />
                </Appare>
              ))}
            </View>
          ))}
        </View>
      ) : null}
      {usage && usage.others.length > 0 && !spenta ? (
        <Appare ritardo={(providers.length + 1) * STAGGER_MS}>
          <Altri tools={usage.others} theme={theme} />
        </Appare>
      ) : null}
      {providers.length > 0 ? <Spiegazione theme={theme} /> : null}
    </View>
  );

  // Dentro il pannello della pillola Paseo gestisce scorrimento e margini: niente ScrollView.
  if (embedded) return body;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.colors.surface0 }} contentContainerStyle={{ padding: layout.compact ? 16 : 24, paddingBottom: 48 }}>
      {body}
    </ScrollView>
  );
}
