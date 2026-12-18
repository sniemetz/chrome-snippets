import { test } from "node:test";
import assert from "node:assert/strict";
import { renderRich } from "../pwa/js/rich-view.js";

// A minimal DOM: elements are { tag, attrs, children }, text nodes are { text }.
function fakeDoc() {
  const el = (tag) => ({ tag, attrs: {}, children: [], setAttribute(k, v) { this.attrs[k] = String(v); }, append(...k) { this.children.push(...k); } });
  return { createElement: el, createTextNode: (text) => ({ text }) };
}
const mount = (html) => {
  const doc = fakeDoc();
  const box = { children: [], replaceChildren(...k) { this.children = k; } };
  renderRich(box, html, doc);
  return box.children;
};
// Compact shape for assertions: tag(children...) and "text".
const shape = (n) => (n.text !== undefined ? JSON.stringify(n.text) : `${n.tag}(${n.children.map(shape).join(",")})`);

test("formatted blocks, inline marks, lists and rules become the matching elements", () => {
  const out = mount("<h1>T</h1><p>a <b>b</b> <i>i</i> <u>u</u></p><ul><li>x</li></ul><hr>");
  assert.deepEqual(out.map(shape), ['h1("T")', 'p("a ",b("b")," ",i("i")," ",u("u"))', 'ul(li("x"))', "hr()"]);
});

test("links get href, rel and target; a javascript: link is only text", () => {
  const [p] = mount('<p><a href="https://e.x/p">l</a> <a href="javascript:alert(1)">bad</a></p>');
  assert.deepEqual(p.children[0].attrs, { href: "https://e.x/p", rel: "noopener noreferrer", target: "_blank" });
  assert.ok(!JSON.stringify(p.children.slice(1)).includes("javascript"));
  assert.equal(p.children.filter((c) => c.tag === "a").length, 1);
});

test("scripts and unknown markup never become elements; only the allowlisted p is left", () => {
  const out = mount('<script>alert(1)</script><p onclick="x()">ok</p><img src="a" onerror="y()">');
  assert.deepEqual(out.map(shape), ['p("ok")']);
  assert.deepEqual(out[0].attrs, {});
});

test("sized text and tables carry only the sanitizer's fixed styles and spans", () => {
  const [p, table] = mount('<p><span style="font-size:20px">big</span></p><table><tr><td colspan="2">c</td></tr></table>');
  assert.deepEqual(p.children[0].attrs, { style: "font-size:20px" });
  assert.equal(shape(table), 'table(tr(td("c")))');
  assert.deepEqual(table.attrs, { style: "border-collapse:collapse" });
  assert.deepEqual(table.children[0].children[0].attrs, { style: "border:1px solid #999;padding:4px 8px", colspan: "2" });
});

test("escaped markup in the text stays literal text", () => {
  const [p] = mount("<p>a &lt;b&gt; c</p>");
  assert.deepEqual(p.children, [{ text: "a <b> c" }]);
});

test("empty or non-string input renders nothing", () => {
  assert.deepEqual(mount(""), []);
  assert.deepEqual(mount(undefined), []);
  assert.deepEqual(mount(null), []);
});
