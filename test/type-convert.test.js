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
  const r = convertContent("html", "rich", "<article><p>x</p></article>");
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

test("md to html renders once", () => {
  const r = convertContent("md", "html", "# T");
  assert.match(r.content, /<h1>T<\/h1>/);
  assert.equal(r.lossy, false);
});
test("md to rich renders and sanitizes; plain constructs are not lossy", () => {
  const r = convertContent("md", "rich", "# T\n\n**b** and [l](https://x.com)\n\n- a\n- b\n\n| a | b |\n| - | - |\n| 1 | 2 |");
  assert.equal(r.lossy, false);
  assert.match(r.content, /<h1>T<\/h1>/);
  assert.match(r.content, /<a [^>]*href="https:\/\/x\.com"/);
  assert.match(r.content, /<table/);
});
test("md to rich: a code block is lossy and may leave nothing", () => {
  const r = convertContent("md", "rich", "```\ncode\n```");
  assert.equal(r.lossy, true);
  assert.equal(typeof r.content, "string");
});
test("md to rich: quote, strikethrough, image and task checkbox are lossy", () => {
  for (const md of ["> q", "~~x~~", "![a](https://x/y.png)", "- [ ] t"]) assert.equal(convertContent("md", "rich", md).lossy, true, md);
});
test("md to rich: a javascript: link loses its href and is lossy", () => {
  const r = convertContent("md", "rich", "[a](javascript:alert(1))");
  assert.doesNotMatch(r.content, /javascript/);
  assert.equal(r.lossy, true);
});
test("text, html and rich to md, and md to text, are unchanged", () => {
  for (const from of ["text", "html", "rich"]) assert.deepEqual(convertContent(from, "md", "<p># x</p>"), { content: "<p># x</p>", lossy: false });
  assert.deepEqual(convertContent("md", "text", "# x"), { content: "# x", lossy: false });
});

import { switchNotice } from "../extension/lib/type-convert.js";
test("switchNotice: which notice a type switch shows, none when the content is empty", () => {
  assert.equal(switchNotice("text", "rich", "a", false, (k) => k), "noticeToRich");
  assert.equal(switchNotice("html", "rich", "<p>a</p>", false, (k) => k), "noticeToRich");
  assert.equal(switchNotice("html", "rich", "<p>a</p>", true, (k) => k), "noticeToRichLossy");
  assert.equal(switchNotice("rich", "text", "<p>a</p>", false, (k) => k), "noticeFromRich");
  assert.equal(switchNotice("rich", "html", "<p>a</p>", false, (k) => k), "noticeRichToHtml");
  assert.equal(switchNotice("md", "html", "# a", false, (k) => k), "noticeMdToHtml");
  assert.equal(switchNotice("md", "rich", "# a", false, (k) => k), "noticeToRich");
  assert.equal(switchNotice("md", "rich", "```\nx\n```", true, (k) => k), "noticeToRichLossy");
  assert.equal(switchNotice("html", "md", "<b>a</b>", false, (k) => k), "noticeToMd");
  assert.equal(switchNotice("rich", "md", "<p>a</p>", false, (k) => k), "noticeToMd");
  assert.equal(switchNotice("text", "html", "a", false, (k) => k), null);
  assert.equal(switchNotice("text", "md", "a", false, (k) => k), null);
  for (const [f, t] of [["text", "rich"], ["md", "rich"], ["rich", "md"], ["md", "html"]]) assert.equal(switchNotice(f, t, "", false, (k) => k), null, `${f}>${t}`);
});
