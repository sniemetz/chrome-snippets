import { test } from "node:test";
import assert from "node:assert/strict";
import { applyMd, linkMd, imageMd } from "../extension/lib/md-edit.js";

const sel = (text, start, end = start) => ({ text, start, end });
const r = (action, text, start, end) => applyMd(action, sel(text, start, end));

test("bold / italic / strike / code wrap a selection and keep it selected", () => {
  assert.deepEqual(r("bold", "a word b", 2, 6), sel("a **word** b", 4, 8));
  assert.deepEqual(r("italic", "a word b", 2, 6), sel("a *word* b", 3, 7));
  assert.deepEqual(r("strike", "a word b", 2, 6), sel("a ~~word~~ b", 4, 8));
  assert.deepEqual(r("code", "a word b", 2, 6), sel("a `word` b", 3, 7));
});
test("without a selection the markers go in with the cursor between them", () => {
  assert.deepEqual(r("bold", "ab", 1), sel("a****b", 3, 3));
  assert.deepEqual(r("italic", "", 0), sel("**", 1, 1));
});
test("the same markers around the selection are removed", () => {
  assert.deepEqual(r("bold", "a **word** b", 4, 8), sel("a word b", 2, 6));
  assert.deepEqual(r("bold", "a **word** b", 2, 10), sel("a word b", 2, 6)); // selection includes the markers
});
test("headings set, replace and toggle the prefix on every selected line", () => {
  assert.deepEqual(r("h2", "title", 0), sel("## title", 3, 3));
  assert.deepEqual(r("h1", "## title", 3), sel("# title", 2, 2));
  assert.deepEqual(r("h2", "## title", 3), sel("title", 0, 0));
  assert.equal(r("h3", "a\nb", 0, 3).text, "### a\n### b");
});
test("lists and quote prefix every selected line and toggle off", () => {
  assert.equal(r("ul", "a\nb", 0, 3).text, "- a\n- b");
  assert.equal(r("ol", "a\nb\nc", 0, 5).text, "1. a\n2. b\n3. c");
  assert.equal(r("task", "a", 0).text, "- [ ] a");
  assert.equal(r("quote", "a\nb", 0, 3).text, "> a\n> b");
  assert.equal(r("ul", "- a\n- b", 0, 7).text, "a\nb");
  assert.equal(r("ol", "1. a\n2. b", 0, 9).text, "a\nb");
  assert.equal(r("quote", "> a", 0).text, "a");
});
test("multi-line prefixing skips blank lines; a collapsed cursor moves with the prefix", () => {
  assert.equal(r("ul", "a\n\nb", 0, 4).text, "- a\n\n- b");
  assert.deepEqual(r("ul", "ab", 1), sel("- ab", 3, 3));
});
test("code block puts fences on their own lines around the selection", () => {
  assert.deepEqual(r("codeblock", "x", 0, 1), sel("```\nx\n```", 4, 5));
  assert.deepEqual(r("codeblock", "a b c", 2, 3), sel("a \n```\nb\n```\n c", 7, 8));
  assert.deepEqual(r("codeblock", "", 0), sel("```\n\n```", 4, 4));
});
test("rule goes on its own line after the cursor line, with a blank line before it", () => {
  assert.equal(r("rule", "a\nb", 0).text, "a\n\n---\n\nb");
  assert.equal(r("rule", "a", 1).text, "a\n\n---\n");
  assert.equal(r("rule", "", 0).text, "---");
});
test("table inserts a 2x2 template on its own lines, first cell selected", () => {
  const t = "| Header | Header |\n| --- | --- |\n| Cell | Cell |";
  assert.deepEqual(r("table", "", 0), sel(t, 2, 8));
  const x = r("table", "para", 4);
  assert.equal(x.text, "para\n\n" + t);
  assert.equal(x.text.slice(x.start, x.end), "Header");
});
test("link and image", () => {
  assert.deepEqual(linkMd(sel("go here now", 3, 7), "https://x.com"), sel("go [here](https://x.com) now", 24, 24));
  assert.deepEqual(linkMd(sel("a", 1), "https://x.com"), sel("a[https://x.com](https://x.com)", 31, 31));
  assert.equal(imageMd(sel("a ", 2), "cat", "https://x/y.png").text, "a ![cat](https://x/y.png)");
  assert.equal(imageMd(sel("a pic b", 2, 5), "pic", "https://x/y.png").text, "a ![pic](https://x/y.png) b");
});
test("CRLF text keeps its line endings; blocks use the same ones", () => {
  assert.equal(r("ul", "a\r\nb", 0, 4).text, "- a\r\n- b");
  assert.equal(r("codeblock", "a\r\nb", 0, 4).text, "```\r\na\r\nb\r\n```");
});
test("out-of-range and reversed indices are clamped, never thrown", () => {
  assert.deepEqual(r("bold", "ab", 99, 99), sel("ab****", 4, 4));
  assert.deepEqual(r("bold", "ab", 2, 0), sel("**ab**", 2, 4));
  assert.deepEqual(r("bold", "ab", -5, 1), sel("**a**b", 2, 3));
  assert.deepEqual(r("nope", "ab", 0), sel("ab", 0, 0));
});
test("bold and italic combine: star runs decide which marker is already there", () => {
  assert.deepEqual(r("italic", "**x**", 2, 3), sel("***x***", 3, 4));
  assert.deepEqual(r("bold", "*x*", 1, 2), sel("***x***", 3, 4));
  assert.deepEqual(r("italic", "***x***", 3, 4), sel("**x**", 2, 3));
  assert.deepEqual(r("bold", "***x***", 3, 4), sel("*x*", 1, 2));
  assert.deepEqual(r("bold", "**x**", 2, 3), sel("x", 0, 1));
  assert.deepEqual(r("italic", "*x*", 1, 2), sel("x", 0, 1));
});
