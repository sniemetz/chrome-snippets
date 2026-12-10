import { test } from "node:test";
import assert from "node:assert/strict";
import { applyMd, linkMd, imageMd, listEnter, listTab } from "../extension/lib/md-edit.js";
import { markdownToHtml } from "../extension/lib/markdown.js";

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

// ----- list behaviour: Enter continues, Tab / Shift+Tab nest -----
const enter = (text, start, end) => listEnter(sel(text, start, end));
const tab = (text, start, end, out = false) => listTab(sel(text, start, end), out);

test("Enter at the end of a list item starts the next item", () => {
  assert.deepEqual(enter("- a", 3), sel("- a\n- ", 6, 6));
  assert.deepEqual(enter("* a", 3), sel("* a\n* ", 6, 6));
  assert.deepEqual(enter("1. a", 4), sel("1. a\n2. ", 8, 8));
  assert.deepEqual(enter("9) a", 4), sel("9) a\n10) ", 9, 9));
  assert.deepEqual(enter("- [x] a", 7), sel("- [x] a\n- [ ] ", 14, 14));
  assert.deepEqual(enter("> a", 3), sel("> a\n> ", 6, 6));
  assert.deepEqual(enter("  - a", 5), sel("  - a\n  - ", 10, 10));
});
test("Enter in the middle of an item splits it", () => {
  assert.deepEqual(enter("- ab", 3), sel("- a\n- b", 6, 6));
});
test("Enter on an empty item ends the list", () => {
  assert.deepEqual(enter("- a\n- ", 6), sel("- a\n", 4, 4));
  assert.deepEqual(enter("  1. ", 5), sel("1. ", 3, 3)); // nested: one level out first; a second Enter then ends the list
  assert.deepEqual(enter("1. ", 3), sel("", 0, 0));
  assert.deepEqual(enter("> ", 2), sel("", 0, 0));
});
test("Enter is left alone outside a list, before the marker, or with a selection; CRLF is kept", () => {
  assert.equal(enter("plain", 5), null);
  assert.equal(enter("- a", 1), null);
  assert.equal(enter("- ab", 2, 4), null);
  assert.deepEqual(enter("- a\r\nb", 3), sel("- a\r\n- \r\nb", 7, 7));
});
test("Tab nests under the previous item by its marker width: valid Markdown", () => {
  const t = tab("- a\n- b", 7);
  assert.equal(t.text, "- a\n  - b");
  assert.match(markdownToHtml(t.text), /<li>a\s*<ul>\s*<li>b<\/li>/);
  const o = tab("1. a\n2. b", 9); // a nested numbered list must start at 1 or it is read as text
  assert.equal(o.text, "1. a\n   1. b");
  assert.match(markdownToHtml(o.text), /<li>a\s*<ol[^>]*>\s*<li>b<\/li>/);
  assert.equal(tab("10. a\n- b", 9).text, "10. a\n    - b");
  assert.equal(tab("1. a\n7) b", 9).text, "1. a\n   1) b");
});
test("Tab: the cursor moves with the text; the first item and an already nested item stay unchanged (the key is still handled, like Rich text)", () => {
  assert.deepEqual(tab("- a\n- b", 7), sel("- a\n  - b", 9, 9));
  assert.deepEqual(tab("- a", 3), sel("- a", 3, 3));
  assert.deepEqual(tab("- a\n  - b", 9), sel("- a\n  - b", 9, 9));
});
test("Tab goes one level deeper than the current one, never two", () => {
  assert.equal(tab("- a\n  - b\n    - c\n- d", 22).text, "- a\n  - b\n    - c\n  - d");
});
test("Shift+Tab goes back to the previous shallower level", () => {
  assert.equal(tab("- a\n  - b", 9, 9, true).text, "- a\n- b");
  assert.equal(tab("- a\n  - b\n    - c", 19, 19, true).text, "- a\n  - b\n  - c");
  assert.deepEqual(tab("- a", 3, 3, true), sel("- a", 3, 3));
});
test("Tab on several selected items nests each; non-list lines make it null", () => {
  assert.equal(tab("- a\n- b\n- c", 4, 11).text, "- a\n  - b\n  - c");
  assert.equal(tab("text", 2), null);
});
test("list buttons swap the marker in place and keep the indent (no doubled markers)", () => {
  assert.equal(r("ul", "   4. asdasd", 12).text, "   - asdasd");
  assert.equal(r("ol", "  - a", 5).text, "  1. a");
  assert.equal(r("task", "1. a", 4).text, "- [ ] a");
  assert.equal(r("ul", "- [ ] a", 7).text, "- a");
  assert.equal(r("quote", "  - a", 5).text, "  > a");
  assert.equal(r("ul", "1. a\n2. b", 0, 9).text, "- a\n- b");
});
test("clicking the same list button again removes the marker and keeps the indent", () => {
  assert.equal(r("ul", "  - a", 5).text, "  a");
  assert.equal(r("ol", "   1. a\n   2. b", 0, 15).text, "   a\n   b");
  assert.equal(r("task", "- [x] a", 7).text, "a");
});
test("the reported case: a numbered item turned bullet, then Tab, nests under the previous item", () => {
  const text = "1. a\n2. b\n   1. c\n   2. d\n   3. e\n   4. f";
  const swapped = r("ul", text, text.length);
  assert.equal(swapped.text, "1. a\n2. b\n   1. c\n   2. d\n   3. e\n   - f");
  assert.equal(listTab({ text: swapped.text, start: swapped.start, end: swapped.end }).text, "1. a\n2. b\n   1. c\n   2. d\n   3. e\n      - f");
});
test("a plain indented line gets the marker after its indent", () => {
  assert.equal(r("ul", "   text", 8).text, "   - text");
});

test("code fences are not lists: Enter and Tab leave them alone, but lists after the fence work", () => {
  assert.equal(enter("```\n1. a", 8), null);
  assert.deepEqual(enter("```\nx\n```\n1. b", 14), sel("```\nx\n```\n1. b\n2. ", 18, 18));
  assert.equal(tab("- a\n```\n- b\n```", 13), null);
  assert.equal(tab("```\n- a\n- b", 11), null);
  assert.equal(tab("```\n- a\n```\n- b\n- c", 21).text, "```\n- a\n```\n- b\n  - c"); // the fenced item above is not a sibling
});
test("a thematic break is not a list item", () => {
  assert.equal(enter("- - -", 5), null);
  assert.equal(enter("* * *", 5), null);
  assert.equal(r("ul", "* * *", 5).text, "- * * *");
});
test("list buttons and Enter keep a quote prefix", () => {
  assert.equal(r("ol", "> - a", 5).text, "> 1. a");
  assert.equal(r("task", "> a", 3).text, "> - [ ] a");
  assert.equal(r("ul", "> - a", 5).text, "> a"); // same list kind again: marker off, quote stays
  assert.deepEqual(enter("> - a", 5), sel("> - a\n> - ", 10, 10));
  assert.deepEqual(enter("> - ", 4), sel("> ", 2, 2));
});
test("Enter on an empty nested item outdents one level; at level 0 it ends the list", () => {
  assert.deepEqual(enter("- a\n  - ", 8), sel("- a\n- ", 6, 6));
});
test("italic and bold work when the selection includes the markers", () => {
  assert.deepEqual(r("italic", "**b**", 0, 5), sel("***b***", 3, 4));
  assert.deepEqual(r("bold", "*b*", 0, 3), sel("***b***", 3, 4));
  assert.deepEqual(r("bold", "**b**", 0, 5), sel("b", 0, 1));
});
test("headings skip blank lines in a multi-line selection", () => {
  assert.equal(r("h1", "a\n\nb", 0, 4).text, "# a\n\n# b");
  assert.equal(r("h1", "# a\n\n# b", 0, 8).text, "a\n\nb");
});
test("inline code around text that contains a backtick uses a longer delimiter", () => {
  assert.equal(r("code", "a`b", 0, 3).text, "`` a`b ``");
  assert.match(markdownToHtml(r("code", "a`b", 0, 3).text), /<code>a`b<\/code>/);
});
test("link and image: brackets in the text and parentheses in the address cannot break the Markdown", () => {
  const l = linkMd(sel("a]b", 0, 3), "https://x.com/a)b");
  assert.equal(l.text, "[a\\]b](https://x.com/a%29b)");
  const html = markdownToHtml(l.text);
  assert.match(html, /<a href="https:\/\/x\.com\/a%29b">a\]b<\/a>/);
  assert.equal(linkMd(sel("", 0), "https://x.com/w_(x)").text, "[https://x.com/w_(x)](https://x.com/w_%28x%29)");
  const i = imageMd(sel("", 0), "a [b]", "https://x/y(1).png");
  assert.equal(i.text, "![a \\[b\\]](https://x/y%281%29.png)");
  assert.match(markdownToHtml(i.text), /<img src="https:\/\/x\/y%281%29\.png" alt="a \[b\]"/);
  assert.equal(linkMd(sel("go", 0, 2), "https://x.com").text, "[go](https://x.com)"); // plain input is untouched
});
test("link text: a trailing backslash and an already escaped bracket keep their meaning", () => {
  const a = linkMd(sel("a\\", 0, 2), "https://x.com");
  assert.equal(a.text, "[a\\\\](https://x.com)");
  assert.match(markdownToHtml(a.text), /<a href="https:\/\/x\.com">a\\<\/a>/);
  const b = linkMd(sel("a\\]b", 0, 4), "https://x.com"); // "\]" is already escaped: not escaped twice
  assert.equal(b.text, "[a\\]b](https://x.com)");
  assert.match(markdownToHtml(b.text), /<a href="https:\/\/x\.com">a\]b<\/a>/);
  assert.equal(linkMd(sel("\\*x\\*", 0, 5), "https://x.com").text, "[\\*x\\*](https://x.com)"); // other escapes untouched
  assert.equal(linkMd(sel("a\\\\", 0, 3), "https://x.com").text, "[a\\\\](https://x.com)"); // an even run is already balanced
});
test("a text that starts with a newline works at caret 0", () => {
  assert.equal(r("ul", "\nabc", 0).text, "- \nabc");
  assert.equal(r("rule", "\nabc", 0).text, "---\nabc");
  assert.equal(r("h1", "\nabc", 0).text, "# \nabc");
});
