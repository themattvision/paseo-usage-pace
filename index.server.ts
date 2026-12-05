import type { PluginServerContext } from "@getpaseo/plugin/server";
import { paintReportRpc, ritmoConfigGetRpc, ritmoConfigSetRpc, ritmoUsageRpc } from "./shared/contract";
import { fetchRitmoUsage } from "./server/usage";
import { getRitmoConfig, setRitmoConfig } from "./server/config";

export default function contribute(server: PluginServerContext) {
  server.handle(ritmoUsageRpc, (input) => fetchRitmoUsage(input.force ?? false));
  server.handle(ritmoConfigGetRpc, () => getRitmoConfig());
  server.handle(ritmoConfigSetRpc, (input) => setRitmoConfig(input));
  server.handle(paintReportRpc, ({ report }) => {
    console.log(`[pillola] ${report}`);
    return {};
  });
  return () => {};
}
