// Fake DOM for toolbar tests: elements with listeners, a textarea with a selection, and an execCommand that edits it like the browser does.
// Minimal fake DOM: elements with listeners, a textarea with selection, and an execCommand that edits it like the browser does.
export class FakeEl {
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
export function makeSetup(createToolbar) {
  return function setup({ value = "", start = 0, end = start, execCommand } = {}) {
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
  const tb = createToolbar(host, ta, { onInput: () => inputs++, t: (k) => k, doc });
  const all = host.all();
  const byLabel = (label) => all.find((x) => x.attrs["aria-label"] === label);
  return { ta, host, tb, doc, calls, all, byLabel, inputs: () => inputs };
}
}
