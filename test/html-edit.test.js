import { test } from "node:test";
import assert from "node:assert/strict";
import { applyHtml, linkHtml, imageHtml, htmlLineBreak, htmlListEnter, htmlListTab } from "../extension/lib/html-edit.js";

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

// ----- lists -----
const balanced = (text) => {
  const stack = [];
  for (const m of text.matchAll(/<(\/?)(ul|ol|li)\b[^>]*>/g)) {
    if (!m[1]) stack.push(m[2]);
    else if (stack.pop() !== m[2]) return false;
  }
  return stack.length === 0;
};
const CB = '<input type="checkbox" disabled> ';

test("list buttons wrap the selected lines as items, one per line", () => {
  const x = r("ul", "a\nb", 0, 3);
  assert.equal(x.text, "<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>");
  assert.deepEqual([x.start, x.end], [0, x.text.length]);
  assert.equal(r("ol", "a", 0, 1).text, "<ol>\n  <li>a</li>\n</ol>");
  assert.equal(r("task", "a", 0, 1).text, `<ul>\n  <li>${CB}a</li>\n</ul>`);
  assert.equal(r("ul", "  x", 0, 3).text, "  <ul>\n    <li>x</li>\n  </ul>"); // indent of the first line is kept
  assert.equal(r("ul", "<li>a</li>\n\n<li>b</li>", 0, 21).text, "<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>"); // existing items stay, blank lines go
  assert.ok(balanced(x.text));
});
test("a list button on no text writes an empty item with the caret inside", () => {
  const x = r("ul", "", 0);
  assert.equal(x.text, "<ul>\n  <li></li>\n</ul>");
  assert.equal(x.start, 11);
  const t = r("task", "", 0);
  assert.equal(t.text.slice(0, t.start).endsWith(CB), true);
});
test("a selected list block swaps ul and ol, unwraps on the same button, and toggles task boxes", () => {
  const ul = "<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>";
  assert.equal(r("ol", ul, 0, ul.length).text, "<ol>\n  <li>a</li>\n  <li>b</li>\n</ol>");
  assert.equal(r("ul", ul, 0, ul.length).text, "a\nb");
  const task = r("task", ul, 0, ul.length).text;
  assert.equal(task, `<ul>\n  <li>${CB}a</li>\n  <li>${CB}b</li>\n</ul>`);
  assert.equal(r("task", task, 0, task.length).text, ul);
});

test("Enter in a list item starts the next item; mid-item it splits; an empty item is removed", () => {
  assert.deepEqual(htmlListEnter(sel("<li>a</li>", 5)), sel("<li>a</li>\n<li></li>", 15, 15));
  assert.deepEqual(htmlListEnter(sel("  <li>a</li>", 7)), sel("  <li>a</li>\n  <li></li>", 19, 19));
  const split = htmlListEnter(sel("<li>ab</li>", 5));
  assert.equal(split.text, "<li>a</li>\n<li>b</li>");
  assert.equal(split.start, split.text.indexOf("b"));
  const task = htmlListEnter(sel(`<li>${CB}a</li>`, 4 + CB.length + 1));
  assert.equal(task.text, `<li>${CB}a</li>\n<li>${CB}</li>`);
  assert.deepEqual(htmlListEnter(sel("a\n<li></li>", 6)), sel("a\n", 2, 2));
});
test("Enter outside a list item, before its content, after it, or with a selection is left alone", () => {
  assert.equal(htmlListEnter(sel("plain", 5)), null);
  assert.equal(htmlListEnter(sel("<li>a</li>", 2)), null);
  assert.equal(htmlListEnter(sel("<li>a</li>", 10)), null);
  assert.equal(htmlListEnter(sel("<li>ab</li>", 4, 6)), null);
});

const L = (items) => `<ul>\n${items.map((i) => `  <li>${i}</li>`).join("\n")}\n</ul>`;
const at = (text, needle) => text.indexOf(needle) + needle.length; // caret at the end of the line holding needle
const tabAt = (text, needle, out = false) => htmlListTab(sel(text, at(text, needle)), out);
const NESTED = "<ul>\n  <li>a\n    <ul>\n      <li>b</li>\n    </ul>\n  </li>\n</ul>";

test("Tab nests an item under the previous one; the result is balanced", () => {
  const x = tabAt(L(["a", "b"]), "<li>b</li>");
  assert.equal(x.text, NESTED);
  assert.ok(balanced(x.text));
  assert.equal(x.text.slice(0, x.start).endsWith("<li>b</li>"), true); // caret stays on the moved item
});
test("Tab on the next sibling joins the existing nested list", () => {
  const text = "<ul>\n  <li>a\n    <ul>\n      <li>b</li>\n    </ul>\n  </li>\n  <li>c</li>\n</ul>";
  const x = tabAt(text, "<li>c</li>");
  assert.equal(x.text, "<ul>\n  <li>a\n    <ul>\n      <li>b</li>\n      <li>c</li>\n    </ul>\n  </li>\n</ul>");
  assert.ok(balanced(x.text));
});
test("Shift+Tab undoes Tab exactly, for the only nested item and for the last of several", () => {
  assert.equal(tabAt(NESTED, "<li>b</li>", true).text, L(["a", "b"]));
  const two = "<ul>\n  <li>a\n    <ul>\n      <li>b</li>\n      <li>c</li>\n    </ul>\n  </li>\n</ul>";
  const x = tabAt(two, "<li>c</li>", true);
  assert.equal(x.text, NESTED.replace("</ul>\n  </li>\n</ul>", "</ul>\n  </li>\n  <li>c</li>\n</ul>"));
  assert.ok(balanced(x.text));
  assert.equal(tabAt(L(["a", "b", "c"]), "<li>b</li>").text.includes("<li>c</li>"), true); // other items survive
});
test("Tab and Shift+Tab that cannot act leave the text unchanged; non-item lines return null", () => {
  const one = L(["a", "b"]);
  assert.deepEqual(tabAt(one, "<li>a</li>"), sel(one, at(one, "<li>a</li>")));
  assert.equal(tabAt(one, "<li>a</li>", true).text, one);
  const two = "<ul>\n  <li>a\n    <ul>\n      <li>b</li>\n      <li>c</li>\n    </ul>\n  </li>\n</ul>";
  assert.equal(tabAt(two, "<li>b</li>", true).text, two); // not the last nested item: not supported
  assert.equal(htmlListTab(sel("<ul>", 2)), null);
  assert.equal(htmlListTab(sel("text", 2)), null);
});
test("a nested list round trip with an ordered list keeps its tag", () => {
  const ol = "<ol>\n  <li>a</li>\n  <li>b</li>\n</ol>";
  const x = tabAt(ol, "<li>b</li>");
  assert.equal(x.text, "<ol>\n  <li>a\n    <ol>\n      <li>b</li>\n    </ol>\n  </li>\n</ol>");
  assert.ok(balanced(x.text));
  assert.equal(tabAt(x.text, "<li>b</li>", true).text, ol);
});

// ----- review fixes -----
test("a list button never wraps tag lines as items: partial or mixed selections stay unchanged", () => {
  const ul = "<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>";
  assert.equal(r("ul", ul, 0, 0).text, ul); // caret on the <ul> line only
  assert.equal(r("ul", ul, 5, ul.length).text, ul); // from an item through </ul>
  const two = "<ul>\n  <li>a</li>\n</ul>\n<ul>\n  <li>b</li>\n</ul>";
  assert.equal(r("ul", two, 0, two.length).text, two);
  assert.equal(r("ol", two, 0, two.length).text, two);
  assert.equal(r("ul", "text\n" + ul, 0, 5 + ul.length).text, "text\n" + ul);
});
test("list blocks with attributes swap and unwrap; nested blocks are left alone", () => {
  const attr = '<ul class="x">\n  <li class="y">a</li>\n</ul>';
  assert.equal(r("ol", attr, 0, attr.length).text, '<ol class="x">\n  <li class="y">a</li>\n</ol>');
  assert.equal(r("ul", attr, 0, attr.length).text, "a");
  const nested = "<ul>\n  <li>a\n    <ul>\n      <li>b</li>\n    </ul>\n  </li>\n</ul>";
  assert.equal(r("ul", nested, 0, nested.length).text, nested);
  assert.equal(r("task", nested, 0, nested.length).text, nested);
  assert.equal(r("ol", nested, 0, nested.length).text, nested);
});
test("Enter does not split inline tags or a line holding several items", () => {
  assert.equal(htmlListEnter(sel("<li><b>ab</b></li>", 8)), null);
  assert.equal(htmlListEnter(sel("<li><b>ab</b></li>", 9)), null);
  assert.equal(htmlListEnter(sel("<li>a</</li>", 7)), null);
  assert.equal(htmlListEnter(sel("<li>a</li><li>b</li>", 5)), null);
  assert.equal(htmlListEnter(sel("<li><b>ab</b></li>", 13)).text, "<li><b>ab</b></li>\n<li></li>"); // after the closed inline tag
});
test("a caret inside an element toggles or swaps it instead of nesting a second one", () => {
  assert.deepEqual(r("h2", "<h1>abc</h1>", 6), sel("<h2>abc</h2>", 6, 6));
  assert.deepEqual(r("h1", "<h1>abc</h1>", 6), sel("abc", 2, 2));
  assert.deepEqual(r("bold", "<strong>abc def</strong>", 11), sel("abc def", 3, 3));
  assert.equal(r("p", "<p>a</p>", 3).text, "a");
  assert.equal(r("bold", "x <strong>a</strong> y <strong>b</strong>", 32).text, "x <strong>a</strong> y b"); // the nearest element
  assert.equal(r("bold", "<strong>a</strong> text", 18).text, "<strong>a</strong><strong></strong> text"); // outside: wraps as before
});
test("a text that starts with a newline works at caret 0", () => {
  assert.equal(r("ul", "\nabc", 0).text, "<ul>\n  <li></li>\n</ul>\nabc");
  assert.equal(r("rule", "\nabc", 0).text, "<hr>\nabc");
  assert.equal(htmlListEnter(sel("\n<li>a</li>", 0)), null);
});
test("the action lookup ignores prototype keys", () => {
  assert.deepEqual(r("constructor", "ab", 0), sel("ab", 0, 0));
  assert.deepEqual(r("toString", "ab", 1), sel("ab", 1, 1));
});
test("Tab and Shift+Tab keep the caret at the same place inside the item", () => {
  const two = L(["a", "bcd"]);
  const mid = two.indexOf("bcd") + 1; // between b and c
  const x = htmlListTab(sel(two, mid));
  assert.equal(x.text.slice(x.start - 1, x.start + 1), "bc");
  assert.equal(x.start, x.text.indexOf("bcd") + 1);
  const back = htmlListTab(sel(x.text, x.start), true);
  assert.equal(back.text, two);
  assert.equal(back.start, mid);
  const home = htmlListTab(sel(two, two.indexOf("<li>bcd") + 4)); // right after "<li>"
  assert.equal(home.start, home.text.indexOf("bcd"));
});
