import { test } from "node:test";
import assert from "node:assert/strict";
import { createHtmlToolbar } from "../extension/lib/html-toolbar.js";
import { makeSetup } from "./helpers/fake-toolbar-dom.js";

const setup = makeSetup(createHtmlToolbar);
const click = (b) => { b.fire("mousedown"); b.fire("click"); };

test("every control has an accessible name; there are 16 buttons and the heading select", () => {
  const { all } = setup();
  const buttons = all.filter((x) => x.tag === "button" && x.className.includes("rt-btn"));
  assert.equal(buttons.length, 16);
  for (const b of [...buttons, ...all.filter((x) => x.tag === "select")]) assert.ok(b.attrs["aria-label"], b.textContent);
  assert.equal(all.filter((x) => x.tag === "select").length, 1);
});
test("Bold, Italic and Underline wrap the selection in semantic tags", () => {
  const s = setup({ value: "a word b", start: 2, end: 6 });
  click(s.byLabel("mdBold"));
  assert.equal(s.ta.value, "a <strong>word</strong> b");
  assert.deepEqual(s.calls, [["insertText", "<strong>word</strong>"]]);
  const u = setup({ value: "x", start: 0, end: 1 });
  click(u.byLabel("htmlUnderline"));
  assert.equal(u.ta.value, "<u>x</u>");
});
test("Line break and Paragraph buttons", () => {
  const s = setup({ value: "ab", start: 1 });
  click(s.byLabel("htmlLineBreak"));
  assert.equal(s.ta.value, "a<br>b");
  const p = setup({ value: "x", start: 0, end: 1 });
  click(p.byLabel("htmlParagraph"));
  assert.equal(p.ta.value, "<p>x</p>");
});
test("Enter continues an <li>; Shift+Enter inserts <br> and a newline; plain Enter elsewhere stays native", () => {
  const s = setup({ value: "<li>a</li>", start: 5 });
  assert.equal(s.ta.fire("keydown", { key: "Enter" }).prevented, true);
  assert.equal(s.ta.value, "<li>a</li>\n<li></li>");
  const b = setup({ value: "ab", start: 1 });
  assert.equal(b.ta.fire("keydown", { key: "Enter", shiftKey: true }).prevented, true);
  assert.equal(b.ta.value, "a<br>\nb");
  const p = setup({ value: "plain", start: 5 });
  assert.equal(p.ta.fire("keydown", { key: "Enter" }).prevented, undefined);
});
test("Tab nests a list item; on a plain line Tab keeps moving focus", () => {
  const s = setup({ value: "<ul>\n  <li>a</li>\n  <li>b</li>\n</ul>", start: 29 });
  assert.equal(s.ta.fire("keydown", { key: "Tab" }).prevented, true);
  assert.match(s.ta.value, /<li>a\n    <ul>\n      <li>b<\/li>/);
  const p = setup({ value: "plain", start: 2 });
  assert.equal(p.ta.fire("keydown", { key: "Tab" }).prevented, undefined);
});
test("the link row writes an <a href> and escapes the address", () => {
  const s = setup({ value: "go here now", start: 3, end: 7 });
  click(s.byLabel("mdLink"));
  const [, row] = s.host.children;
  const [, url, apply] = row.children;
  url.value = "https://x.com/?a=1&b=2";
  apply.fire("click");
  assert.equal(s.ta.value, 'go <a href="https://x.com/?a=1&amp;b=2">here</a> now');
});
test("read-only disables the toolbar and Ctrl+B", () => {
  const s = setup({ value: "x", start: 0, end: 1 });
  s.tb.setReadOnly(true);
  s.ta.fire("keydown", { key: "b", ctrlKey: true });
  click(s.byLabel("mdBold"));
  assert.equal(s.ta.value, "x");
});
