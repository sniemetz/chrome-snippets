import { test } from "node:test";
import assert from "node:assert/strict";
import { toCsv, fromCsv, parseCsv } from "../scripts/l10n-csv.js";
import { LOCALES, loadMessages } from "./helpers/i18n.js";

const all = () => Object.fromEntries(LOCALES.map((l) => [l, loadMessages(l)]));
const clone = (x) => JSON.parse(JSON.stringify(x));

test("export then import reproduces the real locale files (messages, placeholders)", () => {
  const base = all();
  const out = fromCsv(toCsv(base, LOCALES), base);
  for (const l of LOCALES) {
    for (const [key, m] of Object.entries(base[l])) assert.equal(out[l][key].message, m.message, `${l}.${key}`);
    assert.deepEqual(Object.keys(out[l]), Object.keys(base[l]));
  }
});
test("header is key, description, then the locales in order; output starts with a BOM", () => {
  const csv = toCsv(all(), LOCALES);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.equal(csv.slice(1).split("\r\n")[0], "key,description," + LOCALES.join(","));
});
test("cells with comma, quote and newline survive", () => {
  const tricky = { en: { a: { message: 'He said "hi", then\nleft', description: "d, with comma" } }, de: { a: { message: "x" } } };
  const out = fromCsv(toCsv(tricky, ["en", "de"]), tricky);
  assert.equal(out.en.a.message, 'He said "hi", then\nleft');
  assert.equal(parseCsv(toCsv(tricky, ["en", "de"]))[1][1], "d, with comma");
});
test("editing one de cell changes only de's message", () => {
  const base = all();
  const csv = toCsv(base, LOCALES).replace("Schließen", "Zumachen");
  const out = fromCsv(csv, base);
  assert.equal(out.de.btnClose.message, "Zumachen");
  assert.equal(out.en.btnClose.message, base.en.btnClose.message);
  assert.equal(out.fr.btnClose.message, base.fr.btnClose.message);
});
test("changed placeholder token throws naming key and language", () => {
  const base = all();
  const csv = toCsv(base, LOCALES).replace("Exportierte Snippets: $COUNT$", "Exportierte Snippets: $ANZAHL$");
  assert.throws(() => fromCsv(csv, base), /exportDone.*de|de.*exportDone/);
});
test("unknown key and unknown language column throw", () => {
  const base = all();
  const csv = toCsv(base, LOCALES);
  assert.throws(() => fromCsv(csv + "bogusKey,d,x,x,x,x,x,x,x,x,x,x,x\r\n", base), /bogusKey/);
  assert.throws(() => fromCsv(csv.replace(",hu\r\n", ",xx\r\n"), base), /xx/);
});
test("BOM is tolerated on import", () => {
  const base = all();
  assert.doesNotThrow(() => fromCsv(toCsv(base, LOCALES), clone(base)));
  assert.doesNotThrow(() => fromCsv(toCsv(base, LOCALES).slice(1), clone(base)));
});
