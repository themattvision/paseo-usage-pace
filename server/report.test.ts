import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { codexReport, createCodexSource, isCustomCodex } from "./codex.ts";
import { fetchOpenRouter, openRouterAccounts, openRouterReport } from "./openrouter.ts";
import { parseProviders } from "./providers.ts";
import { errorCode, inOrder, otherTools, parseEntries, toProvider, withoutDuplicates } from "./report.ts";

const KEY = "sk-or-v1-secret";
const configured = parseProviders({
  agents: {
    providers: {
      claude: {},
      codex: { command: ["/x/wrapper"] },
      "codex-risparmio": { extends: "codex", label: "Risparmio" },
      "claude-work": { extends: "claude", label: "Work", env: { CLAUDE_CONFIG_DIR: "/w" } },
      ox: { extends: "codex", label: "Ox", env: { OPENAI_API_KEY: KEY, OPENAI_BASE_URL: "https://openrouter.ai/api/v1" } },
      ox2: { extends: "codex", label: "Ox 2", env: { OPENAI_API_KEY: KEY } },
      off: { extends: "codex", enabled: false },
    },
  },
});
const window = { id: "weekly", label: "Weekly", usedPct: 83, resetsAt: "2027-01-01T23:00:00Z", durationSeconds: 604_800 };
const entry = (over: object) => parseEntries([{ id: "claude:a", sourceId: "claude", sourceLabel: "Claude", providerInstances: [{ id: "claude", label: "Claude" }], ...over }])![0]!;

test("every known cause gets its own code", () => {
  assert.equal(errorCode('{"error":{"code":"UNKNOWN_ERROR","message":"Usage is off on this host."}}'), "usage_off");
  assert.equal(errorCode('{"error":{"code":"DAEMON_UNREACHABLE"}}'), "unreachable");
  assert.equal(errorCode("Request timed out"), "timeout");
  assert.equal(errorCode("boom"), "command_failed");
});

test("one unreadable entry does not hide the others, an unknown format is an error", () => {
  assert.equal(parseEntries([{ nope: 1 }, { id: "a", sourceId: "a" }])!.length, 1);
  assert.equal(parseEntries([{ nope: 1 }]), null);
  assert.equal(parseEntries({}), null);
  assert.deepEqual(parseEntries([]), []);
});

test("window length comes from durationSeconds, profiles on the same account are tools and not new limits", () => {
  const provider = toProvider(entry({ report: { status: "available", windows: [{ ...window, durationSeconds: 3600 }] } }), configured);
  assert.equal(provider.windows[0]!.durationSec, 3600);
  assert.equal(provider.windows[0]!.remainingPct, 17);
  assert.deepEqual(provider.tools, ["Claude"]);
  const codex = toProvider(entry({ id: "codex-command:x", sourceId: "codex-command", sourceLabel: "Codex", providerInstances: [], report: { status: "available", windows: [] } }), configured);
  assert.deepEqual(codex.tools, ["Codex", "Risparmio"]);
  assert.equal(codex.toolIds.length, 2);
});

test("a failing provider keeps its last good numbers and their time", () => {
  const provider = toProvider(entry({ report: { status: "error", error: "429 rate limit", retryAt: "2026-12-30T19:00:00Z" }, lastSuccessful: { fetchedAt: "2026-12-30T17:00:00Z", report: { status: "available", windows: [window] } } }));
  assert.equal(provider.problem, "rate_limited");
  assert.equal(provider.showingLastReading, true);
  assert.equal(provider.readAt, "2026-12-30T17:00:00Z");
  assert.equal(provider.retryAt, "2026-12-30T19:00:00Z");
  assert.equal(provider.windows.length, 1);
  assert.equal(toProvider(entry({ refresh: "manual", report: { status: "not_fetched" } })).problem, "not_checked");
  assert.equal(toProvider(entry({ report: { status: "unavailable", problem: { kind: "expired" } } })).problem, "expired");
});

test("active tools without a limit are listed with the reason, missing ones are not", () => {
  const tools = otherTools(
    [
      { provider: "claude", status: "ready", enabled: true },
      { provider: "opencode", status: "ready", enabled: true, label: "OpenCode" },
      { provider: "antigravity", status: "error", enabled: true },
      { provider: "copilot", status: "unavailable", enabled: true },
      { provider: "pi", status: "ready", enabled: false },
    ],
    [entry({})],
    configured,
  );
  assert.deepEqual(tools.map(({ id, reason }) => [id, reason]), [["opencode", "no_limit"], ["antigravity", "sign_in"]]);
});

test("the same Codex account read twice counts once", () => {
  const paseo = entry({ id: "codex:u", sourceId: "codex", account: { label: "a@b.c" } });
  const own = entry({ id: "codex-command:x", sourceId: "codex-command", account: { label: "a@b.c" } });
  assert.deepEqual(withoutDuplicates([paseo, own]), [paseo]);
  assert.equal(withoutDuplicates([own]).length, 1);
});

test("OpenRouter accounts never carry the key and count each key once", () => {
  const accounts = openRouterAccounts(configured);
  assert.deepEqual(accounts.map(({ key }) => key), ["ox"]);
  assert.ok(!JSON.stringify(accounts).includes("sk-or"));
  assert.deepEqual(openRouterAccounts(configured, KEY), []);
});

test("OpenRouter report has only what the vendor says", () => {
  const now = Date.parse("2026-12-30T17:00:00Z");
  const report = openRouterReport(
    { data: { limit: 10, limit_remaining: 4, limit_reset: "weekly", usage_daily: 0.5, free_model_daily_requests: { used: 5, limit: 50 } } },
    { data: { total_credits: 20, total_usage: 7.5 } },
    now,
  );
  assert.ok(report.status === "available");
  assert.deepEqual(report.windows.map(({ id, usedPct, resetsAt }) => [id, usedPct, resetsAt]), [["free_daily", 10, "2026-12-31T00:00:00.000Z"], ["key_limit", 60, undefined]]);
  assert.deepEqual(report.balances!.map(({ id, remaining, used }) => [id, remaining, used]), [["credits", 12.5, 7.5], ["spend_daily", undefined, 0.5]]);
  const bare = openRouterReport({ data: { limit: null } }, null, now);
  assert.ok(bare.status === "available" && bare.windows.length === 0 && bare.balances!.length === 0);
});

test("OpenRouter still answers when credits are forbidden, and reports a refused key", async () => {
  const urls: string[] = [];
  const reply = (status: number) => (async (url: string) => {
    urls.push(url);
    return url.endsWith("/credits") ? new Response("{}", { status: 403 }) : new Response(JSON.stringify({ data: { usage_daily: 1 } }), { status });
  }) as unknown as typeof fetch;
  const report = await fetchOpenRouter({ provider: "ox" }, configured, reply(200));
  assert.equal(report.status, "available");
  assert.ok(urls.every((url) => url.startsWith("https://openrouter.ai/")));
  assert.equal((await fetchOpenRouter({ provider: "ox" }, configured, reply(401))).status, "unavailable");
});

test("Codex is read here only when it has its own command", async () => {
  const launch = (command: string) => ({ command, args: [], env: {} });
  assert.equal(isCustomCodex(launch("/opt/homebrew/bin/codex")), false);
  assert.equal(isCustomCodex(launch("C:\\npm\\codex.cmd")), false);
  assert.equal(isCustomCodex(launch("/x/wrapper.cjs")), true);
  const limits = { rateLimits: { planType: "plus", primary: { usedPercent: 59, windowDurationMins: 300, resetsAt: 1_798_650_966 }, secondary: null, credits: { balance: "2298.9" } } };
  const report = codexReport(limits);
  assert.ok(report.status === "available" && report.windows[0]!.id === "five_hour" && report.balances![0]!.remaining === 2298.9);

  // Un finto app-server: risponde alle tre domande e deve essere chiuso alla fine.
  let stopped = 0;
  let command = "codex";
  const source = createCodexSource(() => launch(command), {
    stop: () => (stopped += 1),
    spawn: () => {
      const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough() });
      child.stdin.on("data", (chunk: Buffer) => {
        for (const line of chunk.toString().trim().split("\n")) {
          const { id } = JSON.parse(line);
          if (id) child.stdout.write(`${JSON.stringify({ id, result: id === 2 ? limits : { account: { email: "a@b.c" } } })}\n`);
        }
      });
      return child as never;
    },
  });
  assert.deepEqual(source.discover({ kind: "global" }), []);
  await assert.rejects(source.fetch());
  command = "/x/wrapper";
  assert.equal(source.discover({ kind: "global" }).length, 1);
  assert.equal((await source.fetch()).status, "available");
  assert.equal(stopped, 1);
  assert.equal(source.discover({ kind: "global" })[0]!.label, "a@b.c");
});

test("l'ordine non dipende da come arrivano", () => {
  const all = ["openrouter:a", "codex:b", "antigravity:c", "claude:d"].map((id) => entry({ id, sourceId: id.split(":")[0]!, sourceLabel: id.split(":")[0]! }));
  assert.deepEqual(inOrder(all).map(({ id }) => id), ["claude:d", "codex:b", "antigravity:c", "openrouter:a"]);
});
