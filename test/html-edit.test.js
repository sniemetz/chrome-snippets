import { test } from "node:test";
import assert from "node:assert/strict";
import { applyHtml, linkHtml, imageHtml, htmlLineBreak } from "../extension/lib/html-edit.js";

const sel = (text, start, end = start) => ({ text, start, end });
const r = (action, text, start, end) => applyHtml(action, sel(text, start, end));

test("inline tags wrap the selection and keep it selected", () => {
  assert.deepEqual(r("bold", "a word b", 2, 6), sel("a <strong>word</strong> b", 10, 14));
  assert.equal(r("italic", "word", 0, 4).text, "<em>word</em>");
  assert.equal(r("underline", "word", 0, 4).text, "<u>word</u>");
  assert.equal(r("strike", "word", 0, 4).text, "<del>word</del>");
  assert.equal(r("code", "word", 0, 4).text, "<code>word</code>");
});
test("without a selection the tags go in with the caret between them", () => {
  assert.deepEqual(r("bold", "ab", 1), sel("a<strong></strong>b", 9, 9));
});
test("the same tag around the selection is removed, inside or outside", () => {
  assert.deepEqual(r("bold", "<strong>word</strong>", 0, 21), sel("word", 0, 4));
  assert.deepEqual(r("bold", "a <strong>word</strong> b", 10, 14), sel("a word b", 2, 6));
});
test("headings wrap, swap the level and unwrap", () => {
  assert.deepEqual(r("h2", "title", 0, 5), sel("<h2>title</h2>", 4, 9));
  assert.equal(r("h2", "<h1>t</h1>", 0, 10).text, "<h2>t</h2>");
  assert.equal(r("h2", "<h2>t</h2>", 0, 10).text, "t");
  assert.equal(r("h3", "<h1>t</h1>", 4, 5).text, "<h3>t</h3>"); // caret text inside: swapped
});
test("paragraph, quote and code block wrap the selection", () => {
  assert.equal(r("p", "x", 0, 1).text, "<p>x</p>");
  assert.equal(r("quote", "x", 0, 1).text, "<blockquote>x</blockquote>");
  assert.equal(r("codeblock", "x", 0, 1).text, "<pre><code>x</code></pre>");
  assert.equal(r("codeblock", "<pre><code>x</code></pre>", 0, 25).text, "x");
});
test("line break is inserted at the end of the selection; Shift+Enter adds a newline", () => {
  assert.deepEqual(r("br", "ab", 1), sel("a<br>b", 5, 5));
  assert.deepEqual(htmlLineBreak(sel("ab", 1)), sel("a<br>\nb", 6, 6));
  assert.equal(htmlLineBreak(sel("a\r\nb", 1)).text, "a<br>\r\n\r\nb");
});
test("rule goes on its own line after the cursor line", () => {
  assert.equal(r("rule", "a\nb", 0).text, "a\n<hr>\nb");
  assert.equal(r("rule", "a", 1).text, "a\n<hr>");
  assert.equal(r("rule", "", 0).text, "<hr>");
});
test("table inserts a template on its own lines with the first header selected", () => {
  const t = "<table>\n  <thead>\n    <tr><th>Header</th><th>Header</th></tr>\n  </thead>\n  <tbody>\n    <tr><td>Cell</td><td>Cell</td></tr>\n  </tbody>\n</table>";
  const x = r("table", "", 0);
  assert.equal(x.text, t);
  assert.equal(x.text.slice(x.start, x.end), "Header");
  assert.equal(r("table", "p", 1).text, "p\n" + t);
});
test("link and image escape attribute values; selected text stays as typed", () => {
  const l = linkHtml(sel("go here now", 3, 7), 'https://x.com/a?b=1&c="2"');
  assert.equal(l.text, 'go <a href="https://x.com/a?b=1&amp;c=&quot;2&quot;">here</a> now');
  assert.equal(l.start, l.text.indexOf(" now"));
  assert.equal(linkHtml(sel("", 0), "https://x.com?a=1&b=2").text, '<a href="https://x.com?a=1&amp;b=2">https://x.com?a=1&amp;b=2</a>');
  assert.equal(imageHtml(sel("", 0), 'a "b"', "https://x/y.png").text, '<img src="https://x/y.png" alt="a &quot;b&quot;">');
  assert.equal(linkHtml(sel("<b>x</b>", 0, 8), "https://x.com").text, '<a href="https://x.com"><b>x</b></a>');
});
test("unknown action, reversed and out-of-range indices never throw", () => {
  assert.deepEqual(r("nope", "ab", 0), sel("ab", 0, 0));
  assert.deepEqual(r("bold", "ab", 2, 0), sel("<strong>ab</strong>", 8, 10));
  assert.deepEqual(r("bold", "ab", 99, 99), sel("ab<strong></strong>", 10, 10));
});
