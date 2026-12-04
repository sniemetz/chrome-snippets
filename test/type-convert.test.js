import { test } from "node:test";
import assert from "node:assert/strict";
import { convertContent } from "../extension/lib/type-convert.js";

test("text to rich: one paragraph per non-empty line, escaped", () => {
  assert.deepEqual(convertContent("text", "rich", "a\nb<c\n\n d"), { content: "<p>a</p><p>b&lt;c</p><p> d</p>", lossy: false });
});
test("rich to text: derived plain text", () => {
  assert.deepEqual(convertContent("rich", "text", "<p>A</p><p>B</p>"), { content: "A\n\nB", lossy: false });
});
test("html to rich is sanitized; lossy only when markup was removed", () => {
  const r = convertContent("html", "rich", "<table><tr><td>x</td></tr></table>");
  assert.equal(r.lossy, true);
  assert.equal(r.content, "<p>x</p>");
  assert.deepEqual(convertContent("html", "rich", "<p>x</p>"), { content: "<p>x</p>", lossy: false });
});
test("rich to html keeps the stored HTML as code", () => {
  assert.deepEqual(convertContent("rich", "html", "<p>x</p>"), { content: "<p>x</p>", lossy: false });
});
test("text and html convert to each other unchanged; same type is a no-op", () => {
  assert.deepEqual(convertContent("text", "html", "a"), { content: "a", lossy: false });
  assert.deepEqual(convertContent("html", "text", "<b>"), { content: "<b>", lossy: false });
  assert.deepEqual(convertContent("rich", "rich", "<p>x</p>"), { content: "<p>x</p>", lossy: false });
});
