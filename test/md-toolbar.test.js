import { test } from "node:test";
import assert from "node:assert/strict";
import { createMdToolbar } from "../extension/lib/md-toolbar.js";

// Minimal fake DOM: elements with listeners, a textarea with selection, and an execCommand that edits it like the browser does.
class FakeEl {
  constructor(tag) { this.tag = tag; this.children = []; this.listeners = {}; this.attrs = {}; this.hidden = false; this.disabled = false; this.value = ""; this.className = ""; this.textContent = ""; this.selectedIndex = 0; this.focused = 0; }
  append(...k) { this.children.push(...k); }
  replaceChildren(...k) { this.children = k; }
  setAttribute(n, v) { this.attrs[n] = v; }
  addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
  fire(t, ev = {}) { const e = { key: "", preventDefault() { this.prevented = true; }, stopPropagation() {}, ...ev }; for (const f of this.listeners[t] ?? []) f(e); return e; }
  focus() { this.focused++; }
  setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }
  all() { return [this, ...this.children.flatMap((c) => c.all?.() ?? [])]; }
}
function setup({ value = "", start = 0, end = start, execCommand } = {}) {
  const calls = [];
  const doc = {
    createElement: (tag) => new FakeEl(tag),
    execCommand: (cmd, _ui, text) => {
      calls.push([cmd, text]);
      if (execCommand) return execCommand(cmd, text, ta);
      if (cmd === "insertText") { ta.value = ta.value.slice(0, ta.selectionStart) + text + ta.value.slice(ta.selectionEnd); ta.selectionStart = ta.selectionEnd = ta.selectionStart + text.length; return true; }
      if (cmd === "delete") { ta.value = ta.value.slice(0, ta.selectionStart) + ta.value.slice(ta.selectionEnd); ta.selectionEnd = ta.selectionStart; return true; }
      return false;
    },
  };
  const ta = new FakeEl("textarea");
  ta.value = value; ta.selectionStart = start; ta.selectionEnd = end;
  const host = new FakeEl("div");
  let inputs = 0;
  const tb = createMdToolbar(host, ta, { onInput: () => inputs++, t: (k) => k, doc });
  const all = host.all();
  const byLabel = (label) => all.find((x) => x.attrs["aria-label"] === label);
  return { ta, host, tb, doc, calls, all, byLabel, inputs: () => inputs };
}
const click = (b) => { b.fire("mousedown"); b.fire("click"); };

test("every toolbar control has an accessible name", () => {
  const { all } = setup();
  const buttons = all.filter((x) => x.tag === "button" && x.className.includes("rt-btn"));
  assert.equal(buttons.length, 13);
  for (const b of [...buttons, ...all.filter((x) => x.tag === "select")]) assert.ok(b.attrs["aria-label"], b.textContent);
});
test("Bold wraps the selection through insertText and reports the edit", () => {
  const s = setup({ value: "a word b", start: 2, end: 6 });
  click(s.byLabel("mdBold"));
  assert.equal(s.ta.value, "a **word** b");
  assert.deepEqual([s.ta.selectionStart, s.ta.selectionEnd], [4, 8]);
  assert.deepEqual(s.calls, [["insertText", "**word**"]]);
  assert.equal(s.inputs(), 1);
});
test("buttons keep the textarea selection (mousedown is prevented)", () => {
  const s = setup();
  assert.equal(s.byLabel("mdBold").fire("mousedown").prevented, true);
});
test("without execCommand support the edit still lands", () => {
  const s = setup({ value: "ab", start: 0, end: 2, execCommand: () => false });
  click(s.byLabel("mdBold"));
  assert.equal(s.ta.value, "**ab**");
});
test("Ctrl+B and Ctrl+I act on the textarea; other keys do not", () => {
  const s = setup({ value: "x", start: 0, end: 1 });
  assert.equal(s.ta.fire("keydown", { key: "b", ctrlKey: true }).prevented, true);
  assert.equal(s.ta.value, "**x**");
  s.ta.fire("keydown", { key: "i", ctrlKey: true });
  assert.equal(s.ta.value, "***x***");
  const before = s.ta.value;
  s.ta.fire("keydown", { key: "b" });
  s.ta.fire("keydown", { key: "b", ctrlKey: true, shiftKey: true });
  assert.equal(s.ta.value, before);
});
test("the heading select applies the chosen level and resets", () => {
  const s = setup({ value: "title", start: 0 });
  const sel = s.all.find((x) => x.tag === "select");
  sel.value = "h2";
  sel.fire("change");
  assert.equal(s.ta.value, "## title");
  assert.equal(sel.selectedIndex, 0);
});
test("read-only: controls are disabled and Ctrl+B does nothing", () => {
  const s = setup({ value: "x", start: 0, end: 1 });
  s.tb.setReadOnly(true);
  for (const x of s.all.filter((x) => x.tag === "button" || x.tag === "select")) assert.equal(x.disabled, true);
  click(s.byLabel("mdBold"));
  s.ta.fire("keydown", { key: "b", ctrlKey: true });
  assert.equal(s.ta.value, "x");
  s.tb.setReadOnly(false);
  click(s.byLabel("mdBold"));
  assert.equal(s.ta.value, "**x**");
});
test("setVisible hides and shows the host", () => {
  const s = setup();
  s.tb.setVisible(false);
  assert.equal(s.host.hidden, true);
  s.tb.setVisible(true);
  assert.equal(s.host.hidden, false);
});
const rowParts = (s) => {
  const row = s.host.children[1];
  const [alt, url, apply, err] = row.children;
  return { row, alt, url, apply, err };
};
test("link row: Apply with a selection yields [selection](url)", () => {
  const s = setup({ value: "go here now", start: 3, end: 7 });
  click(s.byLabel("mdLink"));
  const { row, url, apply } = rowParts(s);
  assert.equal(row.hidden, false);
  url.value = "https://x.com";
  apply.fire("click");
  assert.equal(s.ta.value, "go [here](https://x.com) now");
  assert.equal(row.hidden, true);
});
test("image row: the selection prefills the alt text; Apply inserts ![alt](url)", () => {
  const s = setup({ value: "a pic b", start: 2, end: 5 });
  click(s.byLabel("mdImage"));
  const { alt, url } = rowParts(s);
  assert.equal(alt.value, "pic");
  url.value = "https://x/y.png";
  url.fire("keydown", { key: "Enter" });
  assert.equal(s.ta.value, "a ![pic](https://x/y.png) b");
});
test("image row with an empty address inserts nothing and shows the error", () => {
  const s = setup({ value: "a", start: 1 });
  click(s.byLabel("mdImage"));
  const { err, apply, row } = rowParts(s);
  apply.fire("click");
  assert.equal(s.ta.value, "a");
  assert.equal(err.hidden, false);
  assert.equal(row.hidden, false);
});
test("Esc closes the row and returns focus to the textarea", () => {
  const s = setup({ value: "a", start: 1 });
  click(s.byLabel("mdLink"));
  const { url, row } = rowParts(s);
  const before = s.ta.focused;
  url.fire("keydown", { key: "Escape" });
  assert.equal(row.hidden, true);
  assert.ok(s.ta.focused > before);
});
test("hiding the toolbar closes an open link row, so a stale row cannot apply at old offsets", () => {
  const s = setup({ value: "a", start: 1 });
  click(s.byLabel("mdLink"));
  const { row } = rowParts(s);
  assert.equal(row.hidden, false);
  s.tb.setVisible(false);
  assert.equal(row.hidden, true);
});

test("Enter at the end of a list item starts the next item; elsewhere it stays native", () => {
  const s = setup({ value: "- a", start: 3 });
  assert.equal(s.ta.fire("keydown", { key: "Enter" }).prevented, true);
  assert.equal(s.ta.value, "- a\n- ");
  assert.deepEqual([s.ta.selectionStart, s.ta.selectionEnd], [6, 6]);
  assert.equal(s.inputs(), 1);
  const p = setup({ value: "plain", start: 5 });
  assert.equal(p.ta.fire("keydown", { key: "Enter" }).prevented, undefined);
  assert.equal(p.ta.value, "plain");
});
test("Tab and Shift+Tab nest and unnest a list item; Tab outside a list keeps moving focus", () => {
  const s = setup({ value: "- a\n- b", start: 7 });
  assert.equal(s.ta.fire("keydown", { key: "Tab" }).prevented, true);
  assert.equal(s.ta.value, "- a\n  - b");
  assert.equal(s.ta.fire("keydown", { key: "Tab", shiftKey: true }).prevented, true);
  assert.equal(s.ta.value, "- a\n- b");
  const p = setup({ value: "plain", start: 2 });
  assert.equal(p.ta.fire("keydown", { key: "Tab" }).prevented, undefined);
});
test("list keys are ignored when read-only, with modifiers, or while composing", () => {
  const s = setup({ value: "- a", start: 3 });
  for (const mod of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true }]) {
    assert.equal(s.ta.fire("keydown", { key: "Enter", ...mod }).prevented, undefined);
  }
  s.tb.setReadOnly(true);
  assert.equal(s.ta.fire("keydown", { key: "Enter" }).prevented, undefined);
  assert.equal(s.ta.value, "- a");
});

test("editing the textarea while the link row is open closes it, so Apply cannot write at old offsets", () => {
  const s = setup({ value: "hello world", start: 6, end: 11 });
  click(s.byLabel("mdLink"));
  const { row, url } = rowParts(s);
  s.ta.value = "PREPENDED hello world";
  s.ta.fire("input");
  assert.equal(row.hidden, true);
  url.value = "http://x";
  url.fire("keydown", { key: "Enter" });
  assert.equal(s.ta.value, "PREPENDED hello world"); // nothing was written
});
test("Tab on the first list item is handled (stays in the editor, like Rich text); on a plain line it keeps moving focus", () => {
  const s = setup({ value: "- a", start: 3 });
  assert.equal(s.ta.fire("keydown", { key: "Tab" }).prevented, true);
  assert.equal(s.ta.value, "- a");
  assert.equal(s.ta.fire("keydown", { key: "Tab", shiftKey: true }).prevented, true);
  const p = setup({ value: "plain", start: 2 });
  assert.equal(p.ta.fire("keydown", { key: "Tab" }).prevented, undefined);
});
