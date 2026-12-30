import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Il modulo importa l'SDK, che fuori dall'app non si carica: si legge solo l'oggetto delle traduzioni.
const source = readFileSync(new URL("./i18n.ts", import.meta.url), "utf8");
const body = source.slice(source.indexOf("const resources = {") + "const resources = ".length, source.indexOf("} as const;") + 1);
const resources = new Function(`return ${body}`)() as Record<string, object>;

function flat(value: object, prefix = ""): Record<string, string> {
  return Object.assign({}, ...Object.entries(value).map(([key, item]) => (typeof item === "string" ? { [prefix + key]: item } : flat(item, `${prefix}${key}.`))));
}
const holes = (text: string) => (text.match(/{{\w+}}/g) ?? []).sort().join();

test("every language has the same keys and placeholders, and no colons", () => {
  const base = flat(resources.en!);
  assert.equal(Object.keys(resources).length, 13);
  for (const [language, tree] of Object.entries(resources)) {
    const texts = flat(tree);
    assert.deepEqual(Object.keys(texts).sort(), Object.keys(base).sort(), language);
    for (const [key, text] of Object.entries(texts)) {
      assert.equal(holes(text), holes(base[key]!), `${language} ${key}`);
      assert.ok(!/[:：—–]/.test(text), `${language} ${key}`);
    }
  }
});
