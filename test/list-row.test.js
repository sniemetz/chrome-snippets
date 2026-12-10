import { test } from "node:test";
import assert from "node:assert/strict";
import { tagsText } from "../extension/lib/list-row.js";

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
