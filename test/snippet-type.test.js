import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeType, isHtml } from "../extension/lib/snippet-type.js";

test("normalizeType keeps html and text", () => {
  assert.equal(normalizeType("html"), "html");
  assert.equal(normalizeType("text"), "text");
});
test("normalizeType maps anything else to text", () => {
  for (const v of [undefined, null, "", "md", "HTML", 5, {}, ["html"]]) assert.equal(normalizeType(v), "text");
});
test("isHtml reads the type of a snippet or meta", () => {
  assert.equal(isHtml({ type: "html" }), true);
  assert.equal(isHtml({}), false);
  assert.equal(isHtml(undefined), false);
});
