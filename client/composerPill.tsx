import type {
  PluginButton,
  PluginButtonContentProps,
  PluginButtonRegistration,
  PluginClientContext,
} from "@getpaseo/plugin/client";
import type { PluginText } from "@getpaseo/plugin";
import { ritmoConfigGetRpc, ritmoUsageRpc } from "../shared/contract";
import { messages } from "./i18n";
import { RitmoView } from "./RitmoView";
import { pickFooterWindow, windowTag } from "./useRitmo";

// Pillola sopra il box della chat di ogni agente: "63% 5h" (rimanente della finestra scelta
// nella schermata, la stessa della riga in fondo alla sidebar). Al tocco apre la vista
// completa in un popover, che sui telefoni Paseo mostra come bottom sheet.
// Pillole imperative (addComposerPill) perché l'app 0.18.2 non ha addComposerPillItem:
// una registrazione per agente, seguendo l'elenco agenti come l'esempio local-plugin.
const REFRESH_MS = 60_000;
const PILL_ID = "usage-left";

function UsageSheet({ theme, layout }: PluginButtonContentProps) {
  return <RitmoView theme={theme} layout={layout} embedded />;
}

export function contributeComposerPill(client: PluginClientContext): () => void {
  // App più vecchie senza pillole: niente pillola, il resto del plugin continua a funzionare.
  if (typeof client.addComposerPill !== "function") return () => {};

  const pills = new Map<string, PluginButtonRegistration<PluginText>>();
  const lifetime = new AbortController();
  let stopped = false;
  let label: PluginText = "…";
  let icon: PluginButton<PluginText>["icon"] = "Gauge";

  const button = (): PluginButton<PluginText> => ({
    title: messages.message("footer.title"),
    icon,
    label,
    behavior: { kind: "popover", Content: UsageSheet },
  });

  const register = (agent: { id: string; workspaceId?: string | null }) => {
    if (stopped || !agent.workspaceId || pills.has(agent.id)) return;
    pills.set(
      agent.id,
      client.addComposerPill({ id: PILL_ID, workspaceId: agent.workspaceId, agentId: agent.id, button: button() }),
    );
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
      label = choice && remaining !== null ? `${Math.round(remaining)}% ${windowTag(choice.window)}` : messages.message("common.noData");
      icon = choice?.provider.iconSvg ? { svg: choice.provider.iconSvg } : "Gauge";
    } catch {
      // Lettura fallita: resta l'ultima etichetta buona, si riprova al giro dopo.
      return;
    }
    if (stopped) return;
    for (const pill of pills.values()) pill.update({ label, icon });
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
  };
}
