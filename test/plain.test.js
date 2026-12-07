import { test } from "node:test";
import assert from "node:assert/strict";
import { toPlain, decodeEntities, escapeHtml } from "../extension/lib/plain.js";

test("blocks are separated by a blank line", () => {
  assert.equal(toPlain("<p>A</p><p>B</p>"), "A\n\nB");
  assert.equal(toPlain("<h1>T</h1><p>B</p>"), "T\n\nB");
});
test("lists use - and 1. markers, one item per line", () => {
  assert.equal(toPlain("<ul><li>x</li><li>y</li></ul>"), "- x\n- y");
  assert.equal(toPlain("<ol><li>x</li><li>y</li></ol>"), "1. x\n2. y");
  assert.equal(toPlain("<p>A</p><ul><li>x</li></ul>"), "A\n\n- x");
});
test("nested lists are indented 2 spaces per level", () => {
  assert.equal(toPlain("<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>"), "- a\n  - b\n    - c\n- d");
  assert.equal(toPlain("<ol><li>a<ol><li>b</li><li>c</li></ol></li><li>d</li></ol>"), "1. a\n  1. b\n  2. c\n2. d");
});
test("br is a newline; inline formatting is dropped", () => {
  assert.equal(toPlain("<p>a<br>b <b>c</b></p>"), "a\nb c");
});
test("links read text (url), or just the url", () => {
  assert.equal(toPlain('<p><a href="https://e.com">t</a></p>'), "t (https://e.com)");
  assert.equal(toPlain('<p><a href="https://e.com">https://e.com</a></p>'), "https://e.com");
});
test("entities are decoded; nbsp becomes a space; hostile markup is not echoed", () => {
  assert.equal(toPlain("<p>a &amp; b &lt;c&gt; &nbsp;d &#x27;e&#39;</p>"), "a & b <c>  d 'e'");
  assert.equal(toPlain("<script>x</script><p>ok</p>"), "ok");
});
test("empty and non-string input give empty string", () => {
  assert.equal(toPlain(""), "");
  assert.equal(toPlain(null), "");
});
test("decodeEntities and escapeHtml", () => {
  assert.equal(decodeEntities("&amp;&lt;&gt;&quot;&apos;&#65;&#x42;&nbsp;&zzz;"), '&<>"\'AB &zzz;');
  assert.equal(escapeHtml('a & <b> "c"'), "a &amp; &lt;b&gt; &quot;c&quot;");
});

test("source whitespace is collapsed like rendered HTML; br and nbsp stay", () => {
  assert.equal(toPlain("<p>foo\n   bar\tbaz</p>"), "foo bar baz");
  assert.equal(toPlain("<p>a<br>\n  b</p>"), "a\nb");
  assert.equal(toPlain("<p>a&nbsp;&nbsp;b</p>"), "a  b");
});

test("tables: one line per row, cells joined with |; br in a cell is a space", () => {
  assert.equal(toPlain("<table><tr><th>h</th><th>c</th></tr><tbody><tr><td>d<br>x</td><td><b>e</b></td></tr></tbody></table>"), "h | c\nd x | e");
});
test("a horizontal rule reads ---", () => {
  assert.equal(toPlain("<p>a</p><hr><p>b</p>"), "a\n\n---\n\nb");
});
