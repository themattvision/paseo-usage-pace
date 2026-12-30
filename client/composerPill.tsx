import type {
  PluginButton,
  PluginButtonIconProps,
  PluginButtonRegistration,
  PluginClientContext,
} from "@getpaseo/plugin/client";
import { useRpc, useTranslation } from "@getpaseo/plugin/client";
import { Modal } from "@getpaseo/plugin/client/ui";
import type { PluginText } from "@getpaseo/plugin";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { Platform, View } from "react-native";
import { meshColors } from "../shared/pace";
import { choiceForAgent, readWindow, viewOf, type Choice } from "../shared/summary";
import { paintReportRpc, ritmoConfigGetRpc, ritmoUsageRpc } from "../shared/contract";
import { localeOf, messages } from "./i18n";
import { Logo } from "./icone";
import { MeshFill } from "./MeshFill";
import { paintNativePill, type PillFrame } from "./native";
import { RitmoView } from "./RitmoView";
import { shortValue } from "./testi";
import { onRitmoChange } from "./useRitmo";
import { paintPill, PILL_TEXT } from "./web";

// Pillola sopra il box della chat di ogni agente: "63% 3d 4h" (rimanente e tempo al rinnovo). Fra i limiti fissati
// mostra quello dello strumento che fa girare la chat, altrimenti il primo; in "solo questo" sempre quello. Al tocco apre la vista completa
// in un Modal, che sui telefoni Paseo mostra come bottom sheet.
// Pillole imperative (addComposerPill) perché l'app 0.18.2 non ha addComposerPillItem:
// una registrazione per agente, seguendo l'elenco agenti come l'esempio local-plugin.
// Il comportamento è "action", non "popover": l'app disegna una freccetta su ogni pillola
// popover o menu, e l'utente non la vuole. Il Modal lo monta il componente icona della pillola
// (l'unico pezzo di React dentro la pillola) e si apre con lo store qui sotto.
const REFRESH_MS = 60_000;
const PILL_ID = "usage-left";

type Look = { iconSvg: string | null; color: string | null };
type PillState = { looks: ReadonlyMap<string, Look>; openAgentId: string | null };
let state: PillState = { looks: new Map(), openAgentId: null };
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

/**
 * Icona della pillola, che colora in pastello TUTTA la pillola: sul web aggiunge un fondo al pulsante
 * (client/web.ts), sui telefoni toglie il ritaglio allo slot dell'icona e disegna il mesh da qui
 * (client/native.ts). Se nessuna delle due strade riesce, il mesh resta in un tondino.
 */
function PaceIcon({ color, iconSvg, size, fallback }: { color: string | null; iconSvg: string | null; size: number; fallback: string }) {
  const anchor = useRef<View>(null);
  const [painted, setPainted] = useState(false);
  const frame = useNativeFrame(anchor, color);
  useLayoutEffect(() => {
    const undo = color ? paintPill(anchor.current, meshColors(color)) : null;
    setPainted(undo !== null);
    return () => undo?.();
  }, [color]);
  const orb = color && !painted && !frame;
  return (
    <View ref={anchor} collapsable={false} style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      {color && frame ? (
        <View pointerEvents="none" style={{ position: "absolute", left: frame.left, top: frame.top }}>
          <MeshFill width={frame.width} height={frame.height} color={color} />
        </View>
      ) : null}
      {orb ? (
        <View style={{ position: "absolute" }}>
          <MeshFill width={16} height={16} color={color} />
        </View>
      ) : null}
      {/* View propria con zIndex: il logo resta sopra il fondo. */}
      <View style={{ zIndex: 1 }}>
        <Logo svg={iconSvg} size={orb ? 10 : size} color={color ? PILL_TEXT : fallback} />
      </View>
    </View>
  );
}

/** Solo telefoni: riapplica ogni secondo, perche' un ridisegno dell'app puo' rimettere il ritaglio. */
function useNativeFrame(anchor: RefObject<View | null>, color: string | null): PillFrame | null {
  const report = useRpc(paintReportRpc);
  const [frame, setFrame] = useState<PillFrame | null>(null);
  useEffect(() => {
    if (Platform.OS === "web" || !color) return;
    let lastReport = "";
    const apply = () => {
      const result = paintNativePill(anchor.current, PILL_TEXT);
      setFrame((current) => (JSON.stringify(current) === JSON.stringify(result.frame) ? current : result.frame));
      if (lastReport !== result.report) {
        lastReport = result.report;
        report({ report: `${Platform.OS} ${result.report}`.slice(0, 500) }).catch(() => {});
      }
    };
    const first = setTimeout(apply, 100);
    const timer = setInterval(apply, 1_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [anchor, color, report]);
  return color ? frame : null;
}

function PillIcon(props: PluginButtonIconProps) {
  const { t } = useTranslation(messages);
  const { looks, openAgentId } = useSyncExternalStore(subscribe, getState, getState);
  const agentId = props.context === "agent" ? props.agentId : null;
  const { iconSvg, color } = (agentId ? looks.get(agentId) : null) ?? { iconSvg: null, color: null };
  return (
    <>
      <PaceIcon color={color} iconSvg={iconSvg} size={props.size} fallback={props.color} />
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

  const pills = new Map<string, { button: PluginButtonRegistration<PluginText>; provider: string }>();
  const lifetime = new AbortController();
  let stopped = false;
  let shown: Choice[] = [];
  let status: "loading" | "ok" | "off" = "loading";

  /** Etichetta e aspetto della pillola di una chat, dagli ultimi dati letti. */
  const draw = (provider: string): { label: PluginText; look: Look } => {
    const now = Date.now();
    const choice = choiceForAgent(shown, provider);
    const short = choice && status === "ok" ? shortValue(choice, now, localeOf(client.i18n.locale)) : null;
    const reading = choice?.kind === "window" ? readWindow(choice.window, now) : null;
    return {
      label: status === "loading" ? "…" : short ? `${short.value} ${short.note}`.trim() : messages.message(status === "off" ? "short.usage_off" : "common.noData"),
      // L'etichetta della pillola la colora l'app: il colore va nel fondo. Senza dati nessun colore.
      look: { iconSvg: choice?.provider.iconSvg ?? null, color: short ? (reading?.color ?? null) : null },
    };
  };

  const register = (agent: { id: string; provider: string; workspaceId?: string | null }) => {
    if (stopped || !agent.workspaceId || pills.has(agent.id)) return;
    const agentId = agent.id;
    const { label, look } = draw(agent.provider);
    const button: PluginButton<PluginText> = {
      title: messages.message("footer.title"),
      icon: PillIcon,
      label,
      behavior: { kind: "action", onPress: () => setState({ openAgentId: agentId }) },
    };
    setState({ looks: new Map(state.looks).set(agentId, look) });
    pills.set(agentId, { button: client.addComposerPill({ id: PILL_ID, workspaceId: agent.workspaceId, agentId, button }), provider: agent.provider });
  };
  const unregister = (agentId: string) => {
    pills.get(agentId)?.button.remove();
    pills.delete(agentId);
  };

  const refresh = async () => {
    try {
      const [usage, config] = await Promise.all([client.rpc(ritmoUsageRpc, {}), client.rpc(ritmoConfigGetRpc, {})]);
      shown = viewOf(usage.providers, config.config).shown;
      status = usage.error?.code === "usage_off" ? "off" : "ok";
    } catch {
      // Lettura fallita: resta l'ultima etichetta buona, si riprova al giro dopo.
      return;
    }
    if (stopped) return;
    const looks = new Map<string, Look>();
    for (const [agentId, pill] of pills) {
      const { label, look } = draw(pill.provider);
      looks.set(agentId, look);
      pill.button.update({ label });
    }
    setState({ looks });
  };

  void refresh();
  const timer = setInterval(() => void refresh(), REFRESH_MS);
  const stopListening = onRitmoChange(() => void refresh());

  void client.paseo.agents
    .list({ subscribe: {}, signal: lifetime.signal })
    .then(({ subscription }) => {
      subscription.subscribe({
        snapshot: ({ entries }) => {
          for (const pill of pills.values()) pill.button.remove();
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
    stopListening();
    lifetime.abort();
    for (const pill of pills.values()) pill.button.remove();
    pills.clear();
    setState({ openAgentId: null });
  };
}
