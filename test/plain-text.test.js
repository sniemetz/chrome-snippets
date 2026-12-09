import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { plainText } from "../extension/lib/plain-text.js";

test("plainText: text, html and md give the content; rich gives the flattened text", () => {
  assert.equal(plainText("text", "a"), "a");
  assert.equal(plainText("html", "<b>x</b>"), "<b>x</b>");
  assert.equal(plainText("md", "# T"), "# T");
  assert.equal(plainText("rich", "<p>Hello <b>world</b></p>"), "Hello world");
  assert.equal(plainText(undefined, "a"), "a");
});
// Previews and search run over the whole library: they must never pull in the Markdown renderer or the sanitizer.
test("plain-text.js, filter.js and store.js do not import the renderer or flavours", () => {
  for (const f of ["plain-text.js", "filter.js", "store.js"]) {
    const src = readFileSync(new URL(`../extension/lib/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /from "\.\/(markdown|flavours|sanitize)\.js"/, f);
  }
});
