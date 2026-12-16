import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeRich, SIZE_PRESETS } from "../extension/lib/sanitize.js";
import { toPlain } from "../extension/lib/plain.js";

test("SIZE_PRESETS are the five fixed px values", () => {
  assert.deepEqual(SIZE_PRESETS, { small: 12, normal: 14, large: 16, larger: 20, huge: 28 });
});
test("span keeps 14px (Normal) and 16px (Large)", () => {
  assert.equal(sanitizeRich('<p><span style="font-size:14px">a</span></p>'), '<p><span style="font-size:14px">a</span></p>');
  assert.equal(sanitizeRich('<p><span style="font-size:16px">a</span></p>'), '<p><span style="font-size:16px">a</span></p>');
});

test("keeps allowed markup", () => {
  assert.equal(sanitizeRich("<p>a <b>b</b> <i>c</i> <u>d</u></p>"), "<p>a <b>b</b> <i>c</i> <u>d</u></p>");
  assert.equal(sanitizeRich("<h1>t</h1><h2>u</h2><h3>v</h3>"), "<h1>t</h1><h2>u</h2><h3>v</h3>");
  assert.equal(sanitizeRich("<ul><li>x</li><li>y</li></ul><ol><li>z</li></ol>"), "<ul><li>x</li><li>y</li></ul><ol><li>z</li></ol>");
  assert.equal(sanitizeRich("<p>a<br>b</p>"), "<p>a<br>b</p>");
});

test("maps strong, em, div and wraps bare text", () => {
  assert.equal(sanitizeRich("<strong>a</strong>"), "<p><b>a</b></p>");
  assert.equal(sanitizeRich("<p><em>a</em></p>"), "<p><i>a</i></p>");
  assert.equal(sanitizeRich("<div>x</div>"), "<p>x</p>");
  assert.equal(sanitizeRich("hello"), "<p>hello</p>");
  assert.equal(sanitizeRich("<p>a</p>tail"), "<p>a</p><p>tail</p>");
});

test("links: http/https kept with rel; other schemes unwrapped; extra attributes dropped", () => {
  assert.equal(
    sanitizeRich('<a href="https://e.com/?a=1&b=2" onclick="x()" target="_blank">t</a>'),
    '<p><a href="https://e.com/?a=1&amp;b=2" rel="noopener noreferrer">t</a></p>',
  );
  assert.equal(sanitizeRich('<a href="javascript:alert(1)">t</a>'), "<p>t</p>");
  assert.equal(sanitizeRich('<a href="java\nscript:alert(1)">t</a>'), "<p>t</p>");
  assert.equal(sanitizeRich('<a href="data:text/html,x">t</a>'), "<p>t</p>");
  assert.equal(sanitizeRich("<a>t</a>"), "<p>t</p>");
});

test("span keeps only the four preset font sizes", () => {
  assert.equal(sanitizeRich('<p><span style="font-size:20px">a</span></p>'), '<p><span style="font-size:20px">a</span></p>');
  assert.equal(sanitizeRich('<p><span style="font-size: 12px;">a</span></p>'), '<p><span style="font-size:12px">a</span></p>');
  assert.equal(sanitizeRich('<p><span style="font-size:21px">a</span></p>'), "<p>a</p>");
  assert.equal(sanitizeRich('<p><span style="color:red">a</span></p>'), "<p>a</p>");
  assert.equal(sanitizeRich('<p><span style="font-size:20px;color:red">a</span></p>'), "<p>a</p>");
});

test("hostile input leaves no active content", () => {
  const bad = [
    "<script>alert(1)</script>x",
    "<img src=x onerror=alert(1)>",
    "<svg onload=alert(1)><circle/></svg>",
    "<iframe src=//e.com></iframe>",
    '<p title="a>b" onclick=x>t</p>',
    "<!-- c --><p onmouseover=x>t</p>",
    "<style>p{}</style>t",
    "<p style=\"background:url(javascript:x)\">t</p>",
    "<object data=x></object><embed src=x>",
  ];
  for (const h of bad) {
    const out = sanitizeRich(h);
    assert.doesNotMatch(out, /script|onerror|onclick|onload|onmouse|javascript|<img|<svg|<iframe|<style|<object|<embed|style=|title=/i, `${h} -> ${out}`);
  }
  assert.equal(sanitizeRich("<script>alert(1)</script>x"), "<p>x</p>");
  assert.equal(sanitizeRich('<p title="a>b" onclick=x>t</p>'), "<p>t</p>");
  assert.equal(sanitizeRich("<style>p{}</style>t"), "<p>t</p>");
});

test("unclosed tags are closed; bare < and & are escaped; entities survive", () => {
  assert.equal(sanitizeRich("<b>x"), "<p><b>x</b></p>");
  assert.equal(sanitizeRich("<p>1 < 2 & 3 > 0</p>"), "<p>1 &lt; 2 &amp; 3 &gt; 0</p>");
  assert.equal(sanitizeRich("<p>a &amp; b&nbsp;c</p>"), "<p>a &amp; b&nbsp;c</p>");
  assert.equal(sanitizeRich("<p>1 <b"), "<p>1 &lt;b</p>");
});

test("structure: blocks do not nest, list content is wrapped, empties dropped", () => {
  assert.equal(sanitizeRich("<p>a<p>b"), "<p>a</p><p>b</p>");
  assert.equal(sanitizeRich("<ul>x<li>y</li></ul>"), "<ul><li>x</li><li>y</li></ul>");
  assert.equal(sanitizeRich("<li>x</li>"), "<p>x</p>");
  assert.equal(sanitizeRich("<p></p><b></b>"), "");
  assert.equal(sanitizeRich("<p>a</p>\n<p>b</p>\n"), "<p>a</p><p>b</p>");
  assert.equal(sanitizeRich("<ul><li>a<ul><li>b</li></ul></li></ul>"), "<ul><li>a<ul><li>b</li></ul></li></ul>");
});

test("non-string input gives empty string; output is idempotent", () => {
  assert.equal(sanitizeRich(null), "");
  assert.equal(sanitizeRich(5), "");
  for (const h of [
    "<script>1</script>x", '<a href="https://e.com/?a=1&b=2">t</a>', "<p>1 < 2</p>", "<b>x", "<p>a<p>b", "<ul>x<li>y</li></ul>",
    "<div><strong>a</strong>&nbsp;b</div>", '<span style="font-size:28px">q</span>', "a<br>b",
  ]) {
    const once = sanitizeRich(h);
    assert.equal(sanitizeRich(once), once, h);
  }
});

test("adversarial input: deep nesting does not throw and stays bounded", () => {
  const deep = "<b>".repeat(100000) + "x";
  const out = sanitizeRich(deep);
  assert.match(out, /^<p><b>/);
  assert.equal(sanitizeRich(sanitizeRich(out)), sanitizeRich(out)); // pathological depth: stable after one more pass
  const lists = "<ul><li>".repeat(50000) + "x";
  assert.doesNotThrow(() => sanitizeRich(lists));
  assert.doesNotThrow(() => toPlain(lists));
});
test("adversarial input: many script tags and unclosed quotes finish quickly", () => {
  for (const html of ["<script>".repeat(20000), "<a '".repeat(40000), '<p title="'.repeat(30000)]) {
    const t = Date.now();
    sanitizeRich(html);
    assert.ok(Date.now() - t < 2000, `slow: ${html.slice(0, 12)} ${Date.now() - t}ms`);
  }
});

test("a trailing slash in an unquoted attribute value is not a self-close", () => {
  assert.equal(sanitizeRich("<a href=https://example.com/>text</a>"), '<p><a href="https://example.com/" rel="noopener noreferrer">text</a></p>');
  assert.equal(sanitizeRich("<p>a<br/>b</p>"), "<p>a<br>b</p>");
});

test("a list directly inside a list (Chrome's indent) joins the previous item", () => {
  assert.equal(sanitizeRich("<ul><li>a</li><ul><li>b</li></ul><li>c</li></ul>"), "<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>");
  assert.equal(sanitizeRich("<ol><li>a</li><ol><li>b</li></ol></ol>"), "<ol><li>a<ol><li>b</li></ol></li></ol>");
  assert.equal(sanitizeRich("<ul><ul><li>b</li></ul></ul>"), "<ul><li><ul><li>b</li></ul></li></ul>"); // no previous item: wrapped
});

const TB = '<table style="border-collapse:collapse">';
const CS = ' style="border:1px solid #999;padding:4px 8px"';
const same = (h) => { const o = sanitizeRich(h); assert.equal(sanitizeRich(o), o, `not idempotent: ${h} -> ${o}`); return o; };

test("horizontal rule is kept as a block", () => {
  assert.equal(same("<p>a</p><hr><p>b</p>"), "<p>a</p><hr><p>b</p>");
  assert.equal(same("<p>a<hr/>b</p>"), "<p>a</p><hr><p>b</p>");
});
test("tables keep structure with only the fixed border styles", () => {
  assert.equal(
    same('<table class=x onclick=y><tbody><tr><th>h</th><td style="color:red">c</td></tr></tbody></table>'),
    `${TB}<tbody><tr><th${CS}>h</th><td${CS}>c</td></tr></tbody></table>`,
  );
});
test("colspan and rowspan: integers 2 to 100 only", () => {
  assert.equal(same('<table><tr><td colspan="2" rowspan="3">a</td></tr></table>'), `${TB}<tr><td${CS} colspan="2" rowspan="3">a</td></tr></table>`);
  for (const bad of ['colspan="999999"', 'colspan="1"', 'rowspan="x"', 'colspan="2 onclick=x"']) {
    assert.equal(same(`<table><tr><td ${bad}>a</td></tr></table>`), `${TB}<tr><td${CS}>a</td></tr></table>`, bad);
  }
});
test("cell content is inline: blocks, lists and nested tables become lines", () => {
  assert.equal(same("<table><tr><td><p>a</p><ul><li>b</li></ul></td></tr></table>"), `${TB}<tr><td${CS}>a<br>b</td></tr></table>`);
  const n = same("<table><tr><td>x<table><tr><td>y</td></tr></table></td></tr></table>");
  assert.match(n, /x/);
  assert.match(n, /y/);
  assert.equal((n.match(/<table/g) || []).length, 1, n);
});
test("malformed tables lose no text and stay well formed", () => {
  assert.equal(same("<table><td>x</td></table>"), `${TB}<tr><td${CS}>x</td></tr></table>`);
  assert.equal(same("<table>loose<tr><td>x</td></tr></table>"), `<p>loose</p>${TB}<tr><td${CS}>x</td></tr></table>`);
  assert.equal(same("<td>x</td>"), "<p>x</p>");
  assert.equal(same("<table></table>"), "");
  assert.equal(same("<table><caption>c</caption><tr><td>x</td></tr></table>"), `<p>c</p>${TB}<tr><td${CS}>x</td></tr></table>`);
  assert.equal(same("<table><colgroup><col></colgroup><tr><td>x</td></tr></table>"), `${TB}<tr><td${CS}>x</td></tr></table>`);
  assert.equal(same("<table><tr><td>a<tr><td>b"), `${TB}<tr><td${CS}>a</td></tr><tr><td${CS}>b</td></tr></table>`);
  assert.equal(same("<table><tr><td>a</td></tr></table><p>after</p>"), `${TB}<tr><td${CS}>a</td></tr></table><p>after</p>`);
});

test("flattened cells: source whitespace around blocks adds no blank line", () => {
  assert.equal(same("<table><tr><td>\n  <p>Cell</p>\n</td></tr></table>"), `${TB}<tr><td${CS}>Cell</td></tr></table>`);
  assert.equal(same("<table><tr><td> <p>a</p> <p>b</p> </td></tr></table>"), `${TB}<tr><td${CS}>a<br>b</td></tr></table>`);
});
test("flattened blocks are separated on both sides; words are never glued", () => {
  const cell = (h) => same(`<table><tr><td>${h}</td></tr></table>`);
  assert.equal(cell("<p>a</p>b"), `${TB}<tr><td${CS}>a<br>b</td></tr></table>`);
  assert.equal(cell("<ul><li>c</li></ul>d"), `${TB}<tr><td${CS}>c<br>d</td></tr></table>`);
  assert.equal(cell("a<table><tr><td>b</td></tr></table>c"), `${TB}<tr><td${CS}>a<br>b<br>c</td></tr></table>`);
  assert.equal(same("<ul><li><p>a</p>b</li></ul>"), "<ul><li>a<br>b</li></ul>");
});
test("a rule inside a list item or cell becomes a line break", () => {
  assert.equal(same("<ul><li>one<hr>two</li></ul>"), "<ul><li>one<br>two</li></ul>");
  assert.equal(same("<table><tr><td>one<hr>two</td></tr></table>"), `${TB}<tr><td${CS}>one<br>two</td></tr></table>`);
});

test("mailto links are kept; other schemes are still dropped", () => {
  assert.equal(sanitizeRich('<a href="mailto:a@b.com">m</a>'), '<p><a href="mailto:a@b.com" rel="noopener noreferrer">m</a></p>');
  assert.equal(sanitizeRich('<a href="data:text/html,x">t</a>'), "<p>t</p>");
  assert.equal(sanitizeRich('<a href="mailto:">t</a>'), "<p>t</p>");
});
