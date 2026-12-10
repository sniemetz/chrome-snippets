import { test } from "node:test";
import assert from "node:assert/strict";
import { rowTooltip, tagsText } from "../extension/lib/list-row.js";

test("rowTooltip appends tags in parentheses", () => {
  assert.equal(rowTooltip({ name: "N", tags: ["a", "b"] }), "N (a, b)");
});
test("rowTooltip is the name alone with empty tags", () => {
  assert.equal(rowTooltip({ name: "N", tags: [] }), "N");
});
test("rowTooltip is the name alone when tags is missing", () => {
  assert.equal(rowTooltip({ name: "N" }), "N");
});
test("rowTooltip keeps commas, parentheses and non-ASCII in tags unescaped", () => {
  assert.equal(rowTooltip({ name: "N", tags: ["x, (y)", "é"] }), "N (x, (y), é)");
});
test("tagsText joins tags with a comma and space", () => {
  assert.equal(tagsText({ tags: ["a", "b"] }), "a, b");
});
test("tagsText is empty for no tags or a missing array", () => {
  assert.equal(tagsText({ tags: [] }), "");
  assert.equal(tagsText({}), "");
});

import { rowCopyTip } from "../extension/lib/list-row.js";
test("rowCopyTip: plain rows keep the content tip; html, rich and md rows describe the formatted copy", () => {
  const t = (k) => k;
  assert.equal(rowCopyTip({ type: "text" }, t), "copyContentTip");
  assert.equal(rowCopyTip({}, t), "copyContentTip");
  for (const type of ["html", "rich", "md"]) assert.equal(rowCopyTip({ type }, t), "copyFormattedTip", type);
});
