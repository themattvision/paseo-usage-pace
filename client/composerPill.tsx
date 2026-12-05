import type {
  PluginButton,
  PluginButtonIconProps,
  PluginButtonRegistration,
  PluginClientContext,
} from "@getpaseo/plugin/client";
import { useTranslation } from "@getpaseo/plugin/client";
import { Icon, Modal } from "@getpaseo/plugin/client/ui";
import type { PluginText } from "@getpaseo/plugin";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { meshColors, paceColor, paceFor } from "../shared/pace";
import { ritmoConfigGetRpc, ritmoUsageRpc } from "../shared/contract";
import { messages } from "./i18n";
import { MeshOrb } from "./MeshOrb";
import { RitmoView } from "./RitmoView";
import { pickFooterWindow, windowTag } from "./useRitmo";
import { paintPill } from "./web";

// Pillola sopra il box della chat di ogni agente: "63% 5h" (rimanente della finestra scelta
// nella schermata, la stessa della riga in fondo alla sidebar). Al tocco apre la vista completa
// in un Modal, che sui telefoni Paseo mostra come bottom sheet.
// Pillole imperative (addComposerPill) perché l'app 0.18.2 non ha addComposerPillItem:
// una registrazione per agente, seguendo l'elenco agenti come l'esempio local-plugin.
// Il comportamento è "action", non "popover": l'app disegna una freccetta su ogni pillola
// popover o menu, e l'utente non la vuole. Il Modal lo monta il componente icona della pillola
// (l'unico pezzo di React dentro la pillola) e si apre con lo store qui sotto.
const REFRESH_MS = 60_000;
const PILL_ID = "usage-left";

type PillState = { iconSvg: string | null; color: string | null; openAgentId: string | null };
let state: PillState = { iconSvg: null, color: null, openAgentId: null };
const listeners = new Set<() => void>();
function setState(patch: Partial<PillState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const getState = () => state;

function ProviderIcon({ svg, size, color }: { svg: string | null; size: number; color: string }) {
  return svg ? <Icon icon={{ svg }} size={size} color={color} /> : <Icon name="Gauge" size={size} color={color} />;
}

/**
 * Icona della pillola. Sul web vela di colore tutta la pillola (client/web.ts) e l'icona resta il solo
 * logo, del colore del testo. Dove non si puo' (telefoni nativi) il mesh sta nel tondino.
 */
function PaceIcon({ color, iconSvg, size, fallback, text }: { color: string | null; iconSvg: string | null; size: number; fallback: string; text: string }) {
  const anchor = useRef<View>(null);
  const [painted, setPainted] = useState(false);
  useLayoutEffect(() => {
    const undo = color ? paintPill(anchor.current, meshColors(color), text) : null;
    setPainted(undo !== null);
    return () => undo?.();
  }, [color, text]);
  return (
    <View ref={anchor}>
      {color && !painted ? (
        <MeshOrb color={color}>
          <ProviderIcon svg={iconSvg} size={10} color="#14141a" />
        </MeshOrb>
      ) : (
        <ProviderIcon svg={iconSvg} size={size} color={painted ? text : fallback} />
      )}
    </View>
  );
}

function PillIcon(props: PluginButtonIconProps) {
  const { t } = useTranslation(messages);
  const { iconSvg, color, openAgentId } = useSyncExternalStore(subscribe, getState, getState);
  const agentId = props.context === "agent" ? props.agentId : null;
  return (
    <>
      <PaceIcon color={color} iconSvg={iconSvg} size={props.size} fallback={props.color} text={props.theme.colors.foreground} />
      <Modal
        title={t("screen.title")}
        open={agentId !== null && openAgentId === agentId}
        onOpenChange={(open) => {
          if (!open) setState({ openAgentId: null });
        }}
      >
        <Modal.Content>
          <RitmoView theme={props.theme} layout={props.layout} embedded />
        </Modal.Content>
      </Modal>
    </>
  );
}

export function contributeComposerPill(client: PluginClientContext): () => void {
  // App più vecchie senza pillole: niente pillola, il resto del plugin continua a funzionare.
  if (typeof client.addComposerPill !== "function") return () => {};

  const pills = new Map<string, PluginButtonRegistration<PluginText>>();
  const lifetime = new AbortController();
  let stopped = false;
  let label: PluginText = "…";

  const register = (agent: { id: string; workspaceId?: string | null }) => {
    if (stopped || !agent.workspaceId || pills.has(agent.id)) return;
    const agentId = agent.id;
    const button: PluginButton<PluginText> = {
      title: messages.message("footer.title"),
      icon: PillIcon,
      label,
      behavior: { kind: "action", onPress: () => setState({ openAgentId: agentId }) },
    };
    pills.set(agentId, client.addComposerPill({ id: PILL_ID, workspaceId: agent.workspaceId, agentId, button }));
  };
  const unregister = (agentId: string) => {
    pills.get(agentId)?.remove();
    pills.delete(agentId);
  };

  const refresh = async () => {
    try {
      const [usage, config] = await Promise.all([
        client.rpc(ritmoUsageRpc, {}),
        client.rpc(ritmoConfigGetRpc, {}),
      ]);
      const choice = pickFooterWindow(usage.providers, config.config);
      const remaining = choice?.window.remainingPct ?? null;
      label =
        choice && remaining !== null
          ? `${Math.round(remaining)}% ${windowTag(choice.window)}`
          : messages.message("common.noData");
      const win = choice?.window;
      const pace =
        win && win.usedPct !== null
          ? paceFor(Math.max(0, win.usedPct), win.durationSec ?? 0, win.resetsAt, Date.now())
          : null;
      // L'etichetta della pillola la colora l'app: il colore del ritmo va nel tondino dell'icona.
      setState({
        iconSvg: choice?.provider.iconSvg ?? null,
        color:
          pace && pace.diffPct !== null && pace.elapsedPct !== null
            ? paceColor(pace.diffPct, pace.elapsedPct)
            : null,
      });
    } catch {
      // Lettura fallita: resta l'ultima etichetta buona, si riprova al giro dopo.
      return;
    }
    if (stopped) return;
    for (const pill of pills.values()) pill.update({ label });
  };

  void refresh();
  const timer = setInterval(() => void refresh(), REFRESH_MS);

  void client.paseo.agents
    .list({ subscribe: {}, signal: lifetime.signal })
    .then(({ subscription }) => {
      subscription.subscribe({
        snapshot: ({ entries }) => {
          for (const pill of pills.values()) pill.remove();
          pills.clear();
          for (const { agent } of entries) register(agent);
        },
        update: (message) => {
          if (message.type !== "agent_update") return;
          const update = message.payload;
          if (update.kind === "remove") unregister(update.agentId);
          else register(update.agent);
        },
      });
      return undefined;
    })
    .catch((error: unknown) => {
      if (!stopped) console.error("[usage-pace] agent observation failed", error);
    });

  return () => {
    stopped = true;
    clearInterval(timer);
    lifetime.abort();
    for (const pill of pills.values()) pill.remove();
    pills.clear();
    setState({ openAgentId: null });
  };
}
