import assert from "node:assert/strict";
import { test } from "node:test";
import { clear, meshColors, paceColor, pastel } from "./pace.ts";

const hue = (diff: number, elapsed = 50) => Number(paceColor(diff, elapsed).slice(4).split(",")[0]);

test("rosso sotto la lineetta, giallo in pari, verde con margine, sfumatura in mezzo", () => {
  assert.equal(hue(5), 0);
  assert.equal(hue(0), 48);
  assert.equal(hue(0.5), 48);
  assert.ok(hue(-1) > 48 && hue(-1) < hue(-4));
  assert.equal(hue(-5), 142);
  assert.equal(hue(-80, 90), 142);
});

test("inizio finestra: poco consumato e' gia' verde pieno (schermata del 5 dicembre 2026)", () => {
  assert.equal(hue(-6, 8), 142);
  assert.equal(hue(-8, 8), 142);
  assert.equal(hue(-2, 2), 142);
  assert.equal(hue(0, 0), 142);
  assert.equal(hue(0, 8), 48);
});

test("mesh: tre tinte vicine, senza uscire dal cerchio dei colori", () => {
  assert.deepEqual(meshColors(paceColor(5, 50)), ["hsl(0, 84%, 60%)", "hsl(28, 90%, 62%)", "hsl(336, 90%, 50%)"]);
});

test("pastello: stessa tinta, luminosita' vicina al bianco", () => {
  assert.equal(pastel("hsl(142, 69%, 45%)"), "hsl(142, 69%, 77%)");
});

test("trasparente: stessa tinta, alfa zero", () => {
  assert.equal(clear("hsl(142, 69%, 77%)"), "hsla(142, 69%, 77%, 0)");
});
