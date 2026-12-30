import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProviderUsage } from "./contract.ts";
import { paceColor, RED_START } from "./pace.ts";
import { pickChoice, readBalance, readWindow } from "./summary.ts";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const win = (over: object = {}) => ({ id: "five_hour", label: "5-hour", usedPct: 50, remainingPct: 50, resetsAt: "2026-12-30T14:30:00Z", durationSec: 18_000, ...over });
const provider = (id: string, name: string, over: object = {}): ProviderUsage => ({
  id, name, iconSvg: null, plan: null, problem: null, showingLastReading: false, readAt: null, retryAt: null, manual: false, account: null, tools: [], windows: [], balances: [], ...over,
});
const GREEN = paceColor(0);
const RED = paceColor(2 * RED_START);

test("no data has no color, never green", () => {
  assert.equal(readWindow(win({ usedPct: null }), NOW).color, null);
  const old = readWindow(win({ resetsAt: "2026-12-30T10:00:00Z" }), NOW);
  assert.equal(old.color, null);
  assert.equal(old.renewed, true);
});

test("on pace is green, used up is red, without a pace the level decides", () => {
  assert.equal(readWindow(win(), NOW).color, GREEN);
  assert.equal(readWindow(win({ usedPct: 100, resetsAt: "2026-12-30T12:00:01Z" }), NOW).color, RED);
  assert.equal(readWindow(win({ usedPct: 95, resetsAt: null }), NOW).color, RED);
  assert.equal(readWindow(win({ usedPct: 10, resetsAt: null }), NOW).color, GREEN);
});

test("a balance without a total has no bar", () => {
  const balance = { id: "credits", label: "Credits", used: null, remaining: 2298, limit: null, unit: "credits", resetsAt: null } as const;
  assert.equal(readBalance(balance).usedPct, null);
  assert.equal(readBalance({ ...balance, limit: 0 }).color, null);
  assert.equal(readBalance({ ...balance, remaining: 25, limit: 100 }).usedPct, 75);
});

test("the saved choice survives a missing window, a new account and a different source", () => {
  const weekly = win({ id: "weekly", durationSec: 604_800 });
  const claude = provider("claude:a", "Claude", { windows: [weekly] });
  const codex = provider("codex-command:x", "Codex", { windows: [win(), weekly], balances: [{ id: "credits", label: "Credits", used: null, remaining: 5, limit: null, unit: "credits", resetsAt: null }] });
  const all = [codex, claude];
  const pick = (providerId: string, windowId: string) => {
    const choice = pickChoice(all, { footer: { providerId, windowId } });
    return [choice?.provider.id, choice?.id];
  };
  assert.deepEqual(pick("claude:a", "five_hour"), ["claude:a", "weekly"]);
  assert.deepEqual(pick("claude:old", "weekly"), ["claude:a", "weekly"]);
  assert.deepEqual(pick("codex:u", "weekly"), ["codex-command:x", "weekly"]);
  assert.deepEqual(pick("codex-command:x", "balance:credits"), ["codex-command:x", "balance:credits"]);
  assert.deepEqual(pick("gone:z", "weekly"), ["claude:a", "weekly"]);
  assert.equal(pickChoice([], { footer: null }), null);
});
