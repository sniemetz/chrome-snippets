import { test } from "node:test";
import assert from "node:assert/strict";
import { k, createT, applyI18n } from "../extension/lib/i18n.js";
import { makeT, substitute } from "./helpers/i18n.js";

test("k returns its key", () => assert.equal(k("someKey"), "someKey"));

test("createT returns the message", () => {
  const t = createT((key) => (key === "a" ? "Hello" : ""));
  assert.equal(t("a"), "Hello");
});
test("createT returns the key when the message is missing or empty", () => {
  const t = createT(() => "");
  assert.equal(t("missingKey"), "missingKey");
});
test("createT passes substitutions through", () => {
  let seen;
  const t = createT((key, subs) => { seen = [key, subs]; return "x"; });
  t("a", ["one", "two"]);
  assert.deepEqual(seen, ["a", ["one", "two"]]);
});

class El {
  constructor(attrs) { this.attrs = attrs; this.textContent = ""; this.placeholder = ""; this.title = ""; this.set = {}; }
  getAttribute(n) { return this.attrs[n] ?? null; }
  setAttribute(n, v) { this.set[n] = v; }
}
test("applyI18n fills text, placeholder, title and aria-label from the attributes", () => {
  const els = {
    "[data-i18n]": [new El({ "data-i18n": "a" })],
    "[data-i18n-placeholder]": [new El({ "data-i18n-placeholder": "b" })],
    "[data-i18n-title]": [new El({ "data-i18n-title": "c" })],
    "[data-i18n-aria-label]": [new El({ "data-i18n-aria-label": "d" })],
  };
  const root = { querySelectorAll: (sel) => els[sel] ?? [] };
  applyI18n(root, (key) => `T:${key}`);
  assert.equal(els["[data-i18n]"][0].textContent, "T:a");
  assert.equal(els["[data-i18n-placeholder]"][0].placeholder, "T:b");
  assert.equal(els["[data-i18n-title]"][0].title, "T:c");
  assert.equal(els["[data-i18n-aria-label]"][0].set["aria-label"], "T:d");
});

test("substitute fills $NAME$ from $1 and keeps literal $$", () => {
  const entry = { message: "Saved $NAME$ for $$5", placeholders: { name: { content: "$1" } } };
  assert.equal(substitute(entry, ["Foo"]), "Saved Foo for $5");
});
test("makeT returns the key for an unknown key", () => {
  assert.equal(makeT("en", {})("nope"), "nope");
});
