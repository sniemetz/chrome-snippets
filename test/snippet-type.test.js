import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeType, isHtml } from "../extension/lib/snippet-type.js";

test("normalizeType keeps html and text", () => {
  assert.equal(normalizeType("html"), "html");
  assert.equal(normalizeType("text"), "text");
});
test("normalizeType maps anything else to text", () => {
  for (const v of [undefined, null, "", "markdown", "MD", "HTML", 5, {}, ["html"]]) assert.equal(normalizeType(v), "text");
});
test("isHtml reads the type of a snippet or meta", () => {
  assert.equal(isHtml({ type: "html" }), true);
  assert.equal(isHtml({}), false);
  assert.equal(isHtml(undefined), false);
});

test("normalizeType keeps rich; isRich reads it", async () => {
  const { isRich } = await import("../extension/lib/snippet-type.js");
  assert.equal(normalizeType("rich"), "rich");
  for (const v of ["RICH", null, {}]) assert.equal(normalizeType(v), "text");
  assert.equal(isRich({ type: "rich" }), true);
  assert.equal(isRich({}), false);
  assert.equal(isRich(undefined), false);
  assert.equal(isHtml({ type: "rich" }), false);
});

test("normalizeType keeps md; isMd reads it", async () => {
  const { isMd } = await import("../extension/lib/snippet-type.js");
  assert.equal(normalizeType("md"), "md");
  assert.equal(isMd({ type: "md" }), true);
  assert.equal(isMd({}), false);
  assert.equal(isMd(undefined), false);
  assert.equal(isHtml({ type: "md" }), false);
});
