import { test } from "node:test";
import assert from "node:assert/strict";
import { STRINGS, LOCALES, pickLocale } from "../pwa/js/strings.js";

const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

test("every PWA locale has exactly the English keys and the same {placeholders}", () => {
  assert.equal(Object.keys(LOCALES).length, 10);
  for (const [loc, table] of Object.entries(LOCALES)) {
    assert.deepEqual(Object.keys(table).sort(), Object.keys(STRINGS).sort(), loc);
    for (const [k, v] of Object.entries(table)) {
      assert.equal(typeof v, "string", `${loc}.${k}`);
      assert.ok(v.trim().length > 0, `${loc}.${k} is empty`);
      assert.equal(holes(v), holes(STRINGS[k]), `${loc}.${k} placeholders`);
    }
  }
});

test("pickLocale follows the browser's language list, English as fallback", () => {
  assert.equal(pickLocale(["de-DE", "en"]), "de");
  assert.equal(pickLocale(["en-US", "de"]), null);
  assert.equal(pickLocale(["pt-PT"]), "pt-BR");
  assert.equal(pickLocale(["pt-BR"]), "pt-BR");
  assert.equal(pickLocale(["xx", "fr-CA"]), "fr");
  assert.equal(pickLocale(["zh-CN"]), null);
  assert.equal(pickLocale([]), null);
  assert.equal(pickLocale(undefined), null);
});
