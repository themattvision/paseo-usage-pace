import { spawnProcess, terminateProcess, type PluginServerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { paintReportRpc, ritmoConfigGetRpc, ritmoConfigSetRpc, ritmoEnableRpc, ritmoUsageRpc } from "./shared/contract";
import { createCodexSource } from "./server/codex";
import { getRitmoConfig, setRitmoConfig } from "./server/config";
import { fetchOpenRouter, openRouterAccounts } from "./server/openrouter";
import { configuredProviders } from "./server/providers";
import { enableAndRead, fetchRitmoUsage } from "./server/usage";

export default function contribute(server: PluginServerContext) {
  // Due fonti che Paseo da solo non copre. Si vedono anche nel suo pannello dei consumi.
  if (typeof server.registerUsageSource === "function") {
    server.registerUsageSource({
      id: "openrouter-provider",
      label: "OpenRouter",
      icon: "assets/openrouter.svg",
      input: z.object({ provider: z.string() }),
      discover: async (scope) => {
        const accounts = openRouterAccounts(configuredProviders(), process.env.OPENROUTER_API_KEY);
        return scope.kind === "session" ? accounts.filter(({ provider }) => provider === scope.provider) : accounts;
      },
      fetch: (input) => fetchOpenRouter(input, configuredProviders()),
    });
    const codex = createCodexSource(() => configuredProviders().find(({ id }) => id === "codex")?.launch, {
      spawn: (command, args, options) => spawnProcess(command, args, options),
      stop: (child) => terminateProcess(child),
    });
    server.registerUsageSource({
      id: "codex-command",
      label: "Codex",
      icon: "assets/codex.svg",
      providers: ["codex"],
      input: z.object({}),
      discover: async (scope) => codex.discover(scope),
      fetch: () => codex.fetch(),
    });
  }

  server.handle(ritmoUsageRpc, (input, { paseo }) => fetchRitmoUsage(paseo, input));
  server.handle(ritmoEnableRpc, (_input, { paseo }) => enableAndRead(paseo));
  server.handle(ritmoConfigGetRpc, () => getRitmoConfig());
  server.handle(ritmoConfigSetRpc, (input) => setRitmoConfig(input));
  server.handle(paintReportRpc, ({ report }) => {
    console.log(`[pillola] ${report}`);
    return {};
  });
  return () => {};
}
