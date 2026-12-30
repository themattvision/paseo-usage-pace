import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProviderUsage } from "./contract.ts";
import { paceColor, RED_START } from "./pace.ts";
import { allPins, choiceForAgent, onlyPin, readBalance, readWindow, togglePin, viewOf, type Choice } from "./summary.ts";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const win = (over: object = {}) => ({ id: "five_hour", label: "5-hour", usedPct: 50, remainingPct: 50, resetsAt: "2026-12-30T14:30:00Z", durationSec: 18_000, ...over });
const provider = (id: string, name: string, over: object = {}): ProviderUsage => ({
  id, name, iconSvg: null, plan: null, problem: null, showingLastReading: false, readAt: null, retryAt: null, manual: false, account: null, tools: [], toolIds: [], windows: [], balances: [], ...over,
});
const EMPTY = { footer: null, pins: [], solo: false };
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
    const choice = viewOf(all, { footer: { providerId, windowId }, pins: [], solo: false }).shown[0];
    return [choice?.provider.id, choice?.id];
  };
  assert.deepEqual(pick("claude:a", "five_hour"), ["claude:a", "weekly"]);
  assert.deepEqual(pick("claude:old", "weekly"), ["claude:a", "weekly"]);
  assert.deepEqual(pick("codex:u", "weekly"), ["codex-command:x", "weekly"]);
  assert.deepEqual(pick("codex-command:x", "balance:credits"), ["codex-command:x", "balance:credits"]);
  assert.deepEqual(pick("gone:z", "weekly"), ["claude:a", "weekly"]);
  assert.deepEqual(viewOf([], EMPTY).shown, []);
});

test("piu' fissati, solo uno, di nuovo tutti", () => {
  const claude = provider("claude:a", "Claude", { windows: [win(), win({ id: "weekly" })] });
  const codex = provider("codex-command:x", "Codex", { windows: [win({ id: "weekly" })] });
  const all = [claude, codex];
  const choice = (id: string, windowId: string) => viewOf(all, { ...EMPTY, footer: { providerId: id, windowId } }).shown[0] as Choice;
  const seen = (config: typeof EMPTY | ReturnType<typeof togglePin>, from = all) => viewOf(from, config).shown.map((c) => `${c.provider.name} ${c.id}`);
  const [short, week, other] = [choice("claude:a", "five_hour"), choice("claude:a", "weekly"), choice("codex-command:x", "weekly")];

  // Un file vecchio con il solo footer, o nessun file: quello che si vedeva resta e il nuovo si aggiunge.
  assert.deepEqual(seen(EMPTY), ["Claude five_hour"]);
  let config = togglePin(all, EMPTY, other);
  assert.deepEqual(seen(config), ["Claude five_hour", "Codex weekly"]);
  config = togglePin(all, config, week);

  // Solo uno, poi tutti nello stesso ordine.
  const only = onlyPin(all, config, other);
  assert.deepEqual(seen(only), ["Codex weekly"]);
  assert.equal(viewOf(all, only).pinned.length, 3);
  assert.deepEqual(seen(allPins(only)), seen(config));
  // In modalita' solo un tocco riporta tutti, non toglie.
  assert.deepEqual(seen(togglePin(all, only, short)), seen(config));

  // La finestra da 5 ore sparisce per un po': niente doppioni, e togliere un altro non la fa perdere.
  const without = [provider("claude:a", "Claude", { windows: [win({ id: "weekly" })] }), codex];
  assert.deepEqual(seen(config, without), ["Claude weekly", "Codex weekly"]);
  assert.deepEqual(seen(togglePin(without, config, viewOf(without, config).shown[1] as Choice)), ["Claude five_hour", "Claude weekly"]);

  // L'ultimo non si toglie; "solo" su un non fissato lo fissa.
  assert.deepEqual(seen(togglePin(all, EMPTY, short)), ["Claude five_hour"]);
  assert.deepEqual(seen(allPins(onlyPin(all, EMPTY, other))), ["Claude five_hour", "Codex weekly"]);

  assert.equal(choiceForAgent([short, other], "codex")?.provider.name, "Codex");
  const shared = { ...short, provider: { ...claude, toolIds: ["claude", "my-claude"] } } as Choice;
  assert.equal(choiceForAgent([other, shared], "my-claude")?.provider.name, "Claude");
  assert.equal(choiceForAgent([other, short], "opencode")?.provider.name, "Codex");
});
