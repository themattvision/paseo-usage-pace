import assert from "node:assert/strict";
import { test } from "node:test";
import { paceColor } from "./pace.ts";

const hue = (diff: number) => Number(paceColor(diff).slice(4).split(",")[0]);

test("rosso sotto la lineetta, giallo in pari, verde con margine, sfumatura in mezzo", () => {
  assert.equal(hue(5), 0);
  assert.equal(hue(0), 48);
  assert.equal(hue(0.5), 48);
  assert.ok(hue(-5) > 48 && hue(-5) < hue(-15));
  assert.equal(hue(-20), 142);
  assert.equal(hue(-80), 142);
});
