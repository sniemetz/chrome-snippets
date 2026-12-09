import { test } from "node:test";
import assert from "node:assert/strict";
import { openPalette } from "../extension/lib/overlay.js";

class FakeEl {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.listeners = {};
    this.style = {};
    this.isConnected = true;
    this.value = "";
    this.className = "";
    this.textContent = "";
    this.dataset = {};
  }
  append(...n) { this.children.push(...n); }
  replaceChildren(...n) { this.children = n; }
  addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
  attachShadow() { this.shadow = new FakeEl("shadow"); return this.shadow; }
  querySelector() { return null; }
  focus() {}
  remove() { this.isConnected = false; }
  fire(t, ev = {}) { for (const f of this.listeners[t] ?? []) f({ preventDefault() {}, stopPropagation() {}, ...ev }); }
  findAll(pred, out = []) {
    for (const c of [...this.children, ...(this.shadow ? [this.shadow] : [])]) {
      if (pred(c)) out.push(c);
      if (c instanceof FakeEl) c.findAll(pred, out);
    }
    return out;
  }
}

function env({ search = () => ({ metas: [] }), content = () => ({ content: "BODY" }), focused = null, writeFails = false, noItem = false } = {}) {
  const created = [];
  const written = [];
  const messages = [];
  const copied = [];
  const execCalls = [];
  const doc = {
    activeElement: focused,
    createElement: (t) => { const e = new FakeEl(t); created.push(e); return e; },
    getElementById: () => null,
    documentElement: new FakeEl("html"),
    body: new FakeEl("body"),
    execCommand: (...a) => { execCalls.push(a); return false; },
  };
  const chromeFake = {
    runtime: {
      sendMessage: async (m) => { messages.push(m); return m.type === "snippet-search" ? search(m) : content(m); },
    },
  };
  class FakeItem { constructor(data) { this.data = data; } }
  const nav = { clipboard: {
    writeText: async (t) => { copied.push(t); },
    write: async (items) => {
      if (writeFails) throw new Error("blocked");
      const d = items[0].data;
      written.push({ types: Object.keys(d).sort(), html: await d["text/html"].text(), plain: await d["text/plain"].text() });
    },
  } };
  const win = { getSelection: () => null };
  const g = { document: doc, chrome: chromeFake, navigator: nav, window: win, ...(noItem ? {} : { ClipboardItem: FakeItem }) };
  const saved = {};
  for (const [k, v] of Object.entries(g)) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  }
  const restore = () => {
    for (const k of Object.keys(g)) if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k];
  };
  return { doc, created, messages, copied, written, execCalls, restore };
}
const STRINGS = {
  searchPlaceholder: "Search snippets", noMatches: "No matches", noSnippets: "No snippets yet",
  copiedPaste: "Copied. Press Ctrl+V", copyFailed: "Copy failed", notFound: "Snippet not found", unavailable: "Snippet unavailable",
  copiedHtml: "Copied as HTML", copiedPlainOnly: "Copied as plain text", codePill: "code", showRaw: "show raw", hideRaw: "hide raw", pasteAsCode: "Paste as code", pasteSnippet: "Paste snippet",
  copyRich: "Copy",
};
// detached: no module scope. The injector passes the localized strings in options.strings.
const run = (fn, metas, options = {}) => new Function("return " + fn.toString())()(metas, { strings: STRINGS, ...options });
const meta = (id, name) => ({ id, name, tags: [], preview: `${name} preview` });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const inputEl = (e) => e.created.find((x) => x.tagName === "INPUT");
const rows = (e) => e.created.filter((x) => x.tagName === "LI" && x.className !== "e");

test("self-contained: the function body really runs detached from module scope", () => {
  const e = env();
  try {
    run(openPalette, [meta("1", "a")]);
    assert.ok(e.created.length > 0, "body must create elements (not return early)");
    assert.equal(rows(e).length, 1);
  } finally { e.restore(); }
});

test("lists the metadata it is given: name and preview only", () => {
  const e = env();
  try {
    run(openPalette, [meta("1", "alpha"), meta("2", "beta")]);
    assert.equal(rows(e).length, 2);
    const texts = e.created.filter((x) => x.className === "pv").map((x) => x.textContent);
    assert.deepEqual(texts, ["alpha preview", "beta preview"]);
  } finally { e.restore(); }
});

test("typing sends a snippet-search message to the service worker and shows its result", async () => {
  const e = env({ search: (m) => ({ metas: m.query === "zz" ? [meta("9", "zeta")] : [] }) });
  try {
    run(openPalette, [meta("1", "a")]);
    const input = inputEl(e);
    input.value = "zz";
    input.fire("input");
    await wait(300);
    assert.deepEqual(e.messages, [{ type: "snippet-search", query: "zz" }]);
    assert.equal(rows(e).filter((r) => r.isConnected).length >= 1, true);
    assert.ok(e.created.some((x) => x.textContent === "zeta"));
  } finally { e.restore(); }
});

test("picking a row fetches content by id then inserts it (clipboard fallback with no field focused)", async () => {
  const e = env({ content: (m) => ({ content: `BODY-${m.id}` }) });
  try {
    run(openPalette, [meta("7", "seven")]);
    rows(e)[0].fire("click");
    await wait(50);
    assert.deepEqual(e.messages, [{ type: "snippet-content", id: "7" }]);
    assert.deepEqual(e.copied, ["BODY-7"]);
  } finally { e.restore(); }
});

test("the page never receives snippet content on open (only id, name, tags, preview are used)", () => {
  const e = env();
  try {
    run(openPalette, [{ ...meta("1", "a"), content: "SECRET" }]);
    assert.ok(!e.created.some((x) => x.textContent.includes("SECRET")));
  } finally { e.restore(); }
});

test("copyOnly: picking a snippet never inserts into the focused field, it copies", async () => {
  const field = new FakeEl("textarea");
  field.selectionStart = 0;
  field.selectionEnd = 0;
  const e = env({ focused: field, content: () => ({ content: "BODY" }) });
  try {
    run(openPalette, [meta("7", "seven")], { copyOnly: true });
    rows(e)[0].fire("click");
    await wait(50);
    assert.deepEqual(e.execCalls, []);
    assert.deepEqual(e.copied, ["BODY"]);
  } finally { e.restore(); }
});
test("without copyOnly, a focused text field gets an insert attempt", async () => {
  const field = new FakeEl("textarea");
  field.selectionStart = 0;
  field.selectionEnd = 0;
  field.isConnected = true;
  const e = env({ focused: field, content: () => ({ content: "BODY" }) });
  try {
    run(openPalette, [meta("7", "seven")]);
    rows(e)[0].fire("click");
    await wait(50);
    assert.equal(e.execCalls.length, 1);
    assert.deepEqual(e.execCalls[0], ["insertText", false, "BODY"]);
  } finally { e.restore(); }
});

test("after copying (copyOnly), focus returns to the field/iframe so Ctrl+V lands there", async () => {
  const field = new FakeEl("iframe");
  let focused = 0;
  field.focus = () => { focused++; };
  const e = env({ focused: field, content: () => ({ content: "BODY" }) });
  try {
    run(openPalette, [meta("7", "seven")], { copyOnly: true });
    const before = focused;
    rows(e)[0].fire("click");
    await wait(50);
    assert.deepEqual(e.copied, ["BODY"]);
    assert.ok(focused > before, "target.focus() must be called after the copy");
  } finally { e.restore(); }
});

test("all palette text comes from options.strings", () => {
  const e = env();
  try {
    const strings = Object.fromEntries(Object.keys(STRINGS).map((k) => [k, `S_${k}`]));
    run(openPalette, [], { strings });
    assert.equal(inputEl(e).placeholder, "S_searchPlaceholder");
    const empty = e.created.find((x) => x.className === "e");
    assert.equal(empty.textContent, "S_noSnippets");
  } finally { e.restore(); }
});

test("palette row hover title is 'Full name (tag A, tag B)', or the name alone without tags", () => {
  const e = env();
  try {
    run(openPalette, [{ ...meta("1", "alpha"), tags: ["x", "y z"] }, meta("2", "beta")]);
    assert.deepEqual(rows(e).map((r) => r.title), ["alpha (x, y z)", "beta"]);
  } finally { e.restore(); }
});
test("palette row title also covers search results and a meta without a tags array", async () => {
  const e = env({ search: () => ({ metas: [{ id: "9", name: "zeta", tags: ["t"], preview: "p" }, { id: "8", name: "eta", preview: "p" }] }) });
  try {
    run(openPalette, [meta("1", "a")]);
    const input = inputEl(e);
    input.value = "z";
    input.fire("input");
    await wait(300);
    const titles = rows(e).filter((r) => r.isConnected).map((r) => r.title);
    assert.ok(titles.includes("zeta (t)") && titles.includes("eta"), JSON.stringify(titles));
  } finally { e.restore(); }
});

test("palette shows tags beside the name (class tg), none for a snippet without tags; the preview stays", () => {
  const e = env();
  try {
    run(openPalette, [{ ...meta("1", "alpha"), tags: ["x", "y z"] }, meta("2", "beta")]);
    assert.deepEqual(e.created.filter((x) => x.className === "tg").map((x) => x.textContent), ["x, y z"]);
    assert.deepEqual(e.created.filter((x) => x.className === "pv").map((x) => x.textContent), ["alpha preview", "beta preview"]);
  } finally { e.restore(); }
});
test("palette tags sit on the same line as the name (shared parent), after it", () => {
  const e = env();
  try {
    run(openPalette, [{ ...meta("1", "alpha"), tags: ["x"] }]);
    const line = e.created.find((x) => x.className === "nl");
    assert.deepEqual(line.children.map((c) => c.className), ["n", "tg"]);
  } finally { e.restore(); }
});

// ----- html snippets (1.3) -----
const hmeta = (id, name) => ({ ...meta(id, name), type: "html" });
const keydown = (e, key, extra = {}) => inputEl(e).fire("keydown", { key, ...extra });
const toasts = (e) => e.created.filter((x) => x.className === "t").map((x) => x.textContent);
const pills = (e) => e.created.filter((x) => x.className === "pill" && x.isConnected);

test("text snippet: Enter inserts as before, no raw pill", async () => {
  const field = new FakeEl("textarea");
  const e = env({ focused: field, content: () => ({ content: "T", type: "text" }) });
  try {
    run(openPalette, [meta("1", "t")]);
    keydown(e, "Enter");
    await wait(50);
    assert.deepEqual(e.execCalls[0], ["insertText", false, "T"]);
    assert.equal(e.created.filter((x) => x.className === "pill").length, 0);
  } finally { e.restore(); }
});
test("html snippet: Enter writes text/html + text/plain, never inserts, toast says copied as HTML", async () => {
  const field = new FakeEl("div");
  const e = env({ focused: field, content: () => ({ content: "<b>x</b>", type: "html" }) });
  try {
    run(openPalette, [hmeta("1", "h")]);
    keydown(e, "Enter");
    await wait(50);
    assert.deepEqual(e.written, [{ types: ["text/html", "text/plain"], html: "<b>x</b>", plain: "<b>x</b>" }]);
    assert.deepEqual(e.execCalls, []);
    assert.deepEqual(toasts(e), ["Copied as HTML"]);
  } finally { e.restore(); }
});
test("html snippet: clicking the row acts like Enter (copy HTML)", async () => {
  const e = env({ content: () => ({ content: "<i>y</i>", type: "html" }) });
  try {
    run(openPalette, [hmeta("1", "h")]);
    rows(e)[0].fire("click");
    await wait(50);
    assert.equal(e.written.length, 1);
    assert.deepEqual(e.execCalls, []);
  } finally { e.restore(); }
});
test("html snippet: Shift+Enter inserts the raw code into a focused editable field", async () => {
  const field = new FakeEl("textarea");
  field.selectionStart = 0;
  field.selectionEnd = 0;
  const e = env({ focused: field, content: () => ({ content: "<b>x</b>", type: "html" }) });
  try {
    run(openPalette, [hmeta("1", "h")]);
    keydown(e, "Enter", { shiftKey: true });
    await wait(50);
    assert.deepEqual(e.execCalls[0], ["insertText", false, "<b>x</b>"]);
    assert.deepEqual(e.written, []);
  } finally { e.restore(); }
});
test("html snippet: Shift+Enter with no editable target copies the raw code as plain text", async () => {
  const e = env({ content: () => ({ content: "<b>x</b>", type: "html" }) });
  try {
    run(openPalette, [hmeta("1", "h")]);
    keydown(e, "Enter", { shiftKey: true });
    await wait(50);
    assert.deepEqual(e.copied, ["<b>x</b>"]);
    assert.deepEqual(e.written, []);
  } finally { e.restore(); }
});
test("code pill: only on the highlighted html row; clicking it inserts the code", async () => {
  const field = new FakeEl("textarea");
  field.selectionStart = 0;
  field.selectionEnd = 0;
  const e = env({ focused: field, content: () => ({ content: "<b>x</b>", type: "html" }) });
  try {
    run(openPalette, [hmeta("1", "h1"), hmeta("2", "h2")]);
    const p = e.created.filter((x) => x.className === "pill");
    assert.equal(p.length, 1);
    assert.equal(p[0].textContent, "code");
    p[0].fire("click");
    await wait(50);
    assert.deepEqual(e.execCalls[0], ["insertText", false, "<b>x</b>"]);
    assert.deepEqual(e.messages.at(-1), { type: "snippet-content", id: "1" });
  } finally { e.restore(); }
});
test("html copy blocked by write(): falls back to plain text and the toast says so", async () => {
  const e = env({ writeFails: true, content: () => ({ content: "<b>x</b>", type: "html" }) });
  try {
    run(openPalette, [hmeta("1", "h")]);
    keydown(e, "Enter");
    await wait(50);
    assert.deepEqual(e.copied, ["<b>x</b>"]);
    assert.deepEqual(toasts(e), ["Copied as plain text"]);
  } finally { e.restore(); }
});
test("html copy without ClipboardItem: falls back to plain text and the toast says so", async () => {
  const e = env({ noItem: true, content: () => ({ content: "<b>x</b>", type: "html" }) });
  try {
    run(openPalette, [hmeta("1", "h")]);
    keydown(e, "Enter");
    await wait(50);
    assert.deepEqual(e.copied, ["<b>x</b>"]);
    assert.deepEqual(toasts(e), ["Copied as plain text"]);
  } finally { e.restore(); }
});
test("copyOnly: html Shift+Enter copies, never inserts", async () => {
  const field = new FakeEl("textarea");
  const e = env({ focused: field, content: () => ({ content: "<b>x</b>", type: "html" }) });
  try {
    run(openPalette, [hmeta("1", "h")], { copyOnly: true });
    keydown(e, "Enter", { shiftKey: true });
    await wait(50);
    assert.deepEqual(e.execCalls, []);
    assert.deepEqual(e.copied, ["<b>x</b>"]);
  } finally { e.restore(); }
});

// ----- expanded raw-content pane (1.3) -----
const tog = (e) => e.created.find((x) => x.className === "tog");
const paneEl = (e) => e.created.filter((x) => x.className === "pane" && x.isConnected).at(-1);
const pane = (e) => paneEl(e)?.children[0];
const paneButtons = (e) => paneEl(e).children[1].children.map((x) => x.textContent);

test("expand toggle shows a read-only textarea with the selected snippet's content; toggling again removes it", async () => {
  const e = env({ content: () => ({ content: "RAW BODY", type: "text" }) });
  try {
    run(openPalette, [meta("1", "a")]);
    assert.equal(tog(e).textContent, "show raw");
    tog(e).fire("click");
    await wait(30);
    assert.equal(pane(e).readOnly, true);
    assert.equal(pane(e).value, "RAW BODY");
    assert.equal(tog(e).textContent, "hide raw");
    tog(e).fire("click");
    assert.equal(pane(e), undefined);
  } finally { e.restore(); }
});
test("expanded: a row click only selects and loads, it never inserts or copies", async () => {
  const field = new FakeEl("textarea");
  const e = env({ focused: field, content: (m) => ({ content: `C${m.id}`, type: "text" }) });
  try {
    run(openPalette, [meta("1", "a"), meta("2", "b")]);
    tog(e).fire("click");
    await wait(30);
    rows(e).filter((r) => r.isConnected).at(-1).fire("click");
    await wait(30);
    assert.deepEqual(e.execCalls, []);
    assert.deepEqual(e.copied, []);
    assert.deepEqual(e.written, []);
    assert.equal(pane(e).value, "C2");
  } finally { e.restore(); }
});
test("expanded: arrow keys move the highlight and the pane follows; Enter still acts", async () => {
  const field = new FakeEl("textarea");
  field.selectionStart = 0;
  field.selectionEnd = 0;
  const e = env({ focused: field, content: (m) => ({ content: `C${m.id}`, type: "text" }) });
  try {
    run(openPalette, [meta("1", "a"), meta("2", "b")]);
    tog(e).fire("click");
    await wait(30);
    keydown(e, "ArrowDown");
    await wait(30);
    assert.equal(pane(e).value, "C2");
    keydown(e, "Enter");
    await wait(30);
    assert.deepEqual(e.execCalls[0], ["insertText", false, "C2"]);
  } finally { e.restore(); }
});
test("expanded: a slow earlier response never overwrites the newer one", async () => {
  const e = env({ content: (m) => new Promise((r) => setTimeout(() => r({ content: `C${m.id}`, type: "text" }), m.id === "1" ? 120 : 10)) });
  try {
    run(openPalette, [meta("1", "a"), meta("2", "b")]);
    tog(e).fire("click");
    keydown(e, "ArrowDown");
    await wait(200);
    assert.equal(pane(e).value, "C2");
  } finally { e.restore(); }
});
test("expanded: HTML-looking content is shown as text only, never set through innerHTML", async () => {
  const evil = '<script>alert(1)</script><img src=x onerror="alert(2)">';
  Object.defineProperty(FakeEl.prototype, "innerHTML", { set() { throw new Error("innerHTML used"); }, configurable: true });
  const e = env({ content: () => ({ content: evil, type: "html" }) });
  try {
    run(openPalette, [hmeta("1", "h")]);
    tog(e).fire("click");
    await wait(30);
    assert.equal(pane(e).value, evil);
    assert.ok(!e.created.some((x) => x.textContent.includes("<script>")));
  } finally { delete FakeEl.prototype.innerHTML; e.restore(); }
});
test("expanded pane buttons: html gets Copy + Paste as code, text gets Paste snippet", async () => {
  const e = env({ content: (m) => ({ content: "x", type: m.id === "1" ? "html" : "text" }) });
  try {
    run(openPalette, [hmeta("1", "h"), meta("2", "t")]);
    tog(e).fire("click");
    await wait(30);
    assert.deepEqual(paneButtons(e), ["Copy", "Paste as code"]);
    keydown(e, "ArrowDown");
    await wait(30);
    assert.deepEqual(paneButtons(e), ["Paste snippet"]);
  } finally { e.restore(); }
});

test("expanded: keys typed in the pane textarea drive the palette too (Enter acts, arrows move)", async () => {
  const field = new FakeEl("textarea");
  field.selectionStart = 0;
  field.selectionEnd = 0;
  const e = env({ focused: field, content: (m) => ({ content: `C${m.id}`, type: "text" }) });
  try {
    run(openPalette, [meta("1", "a"), meta("2", "b")]);
    tog(e).fire("click");
    await wait(30);
    pane(e).fire("keydown", { key: "ArrowDown" });
    await wait(30);
    assert.equal(pane(e).value, "C2");
    pane(e).fire("keydown", { key: "Enter" });
    await wait(30);
    assert.deepEqual(e.execCalls[0], ["insertText", false, "C2"]);
  } finally { e.restore(); }
});
test("expanded: pane buttons are cleared while the next snippet loads (no action on the old one)", async () => {
  const e = env({ content: (m) => new Promise((r) => setTimeout(() => r({ content: `C${m.id}`, type: "html" }), m.id === "2" ? 80 : 5)) });
  try {
    run(openPalette, [hmeta("1", "a"), hmeta("2", "b")]);
    tog(e).fire("click");
    await wait(30);
    assert.equal(paneButtons(e).length, 2);
    keydown(e, "ArrowDown");
    assert.deepEqual(paneButtons(e), []);
    await wait(120);
    assert.equal(paneButtons(e).length, 2);
  } finally { e.restore(); }
});

// ----- rich snippets: the service worker answers { content: stored HTML (the code), html: sanitized, plain: flattened text, type: "rich" } -----
const rmeta = (id, name) => ({ ...meta(id, name), type: "rich" });
const RICH = () => ({ content: "<p>A <b>b</b></p>", html: "<p>A <b>b</b></p>", plain: "A b", type: "rich" });

test("rich snippet: Enter writes text/html (sanitized html) + text/plain (derived), never inserts", async () => {
  const field = new FakeEl("div");
  const e = env({ focused: field, content: RICH });
  try {
    run(openPalette, [rmeta("1", "r")]);
    keydown(e, "Enter");
    await wait(50);
    assert.deepEqual(e.written, [{ types: ["text/html", "text/plain"], html: "<p>A <b>b</b></p>", plain: "A b" }]);
    assert.deepEqual(e.execCalls, []);
    assert.deepEqual(toasts(e), ["Copied as HTML"]);
  } finally { e.restore(); }
});
test("rich snippet: Shift+Enter inserts the code (the stored HTML)", async () => {
  const field = new FakeEl("textarea");
  field.selectionStart = 0;
  field.selectionEnd = 0;
  const e = env({ focused: field, content: RICH });
  try {
    run(openPalette, [rmeta("1", "r")]);
    keydown(e, "Enter", { shiftKey: true });
    await wait(50);
    assert.deepEqual(e.execCalls[0], ["insertText", false, "<p>A <b>b</b></p>"]);
    assert.deepEqual(e.written, []);
  } finally { e.restore(); }
});
test("rich snippet: only the highlighted rich row has the code pill; clicking it pastes the code", async () => {
  const field = new FakeEl("textarea");
  field.selectionStart = 0;
  field.selectionEnd = 0;
  const e = env({ focused: field, content: RICH });
  try {
    run(openPalette, [rmeta("1", "r1"), rmeta("2", "r2")]);
    const p = e.created.filter((x) => x.className === "pill");
    assert.equal(p.length, 1);
    assert.equal(p[0].textContent, "code");
    p[0].fire("click");
    await wait(50);
    assert.deepEqual(e.execCalls[0], ["insertText", false, "<p>A <b>b</b></p>"]);
  } finally { e.restore(); }
});
test("rich snippet: a blocked clipboard write falls back to the plain text and the toast says so", async () => {
  const e = env({ writeFails: true, content: RICH });
  try {
    run(openPalette, [rmeta("1", "r")]);
    keydown(e, "Enter");
    await wait(50);
    assert.deepEqual(e.copied, ["A b"]);
    assert.deepEqual(toasts(e), ["Copied as plain text"]);
  } finally { e.restore(); }
});
test("rich snippet: expanded pane shows the code with Copy and Paste as code buttons", async () => {
  const e = env({ content: RICH });
  try {
    run(openPalette, [rmeta("1", "r")]);
    tog(e).fire("click");
    await wait(30);
    assert.equal(pane(e).value, "<p>A <b>b</b></p>");
    assert.deepEqual(paneButtons(e), ["Copy", "Paste as code"]);
  } finally { e.restore(); }
});
test("rich snippet whose sanitized html is empty: no empty HTML copy, the plain text path is used", async () => {
  const field = new FakeEl("textarea");
  field.selectionStart = 0;
  field.selectionEnd = 0;
  const e = env({ focused: field, content: () => ({ content: "<p></p>", html: "", plain: "T", type: "rich" }) });
  try {
    run(openPalette, [rmeta("1", "r")]);
    keydown(e, "Enter");
    await wait(50);
    assert.deepEqual(e.written, []);
    assert.deepEqual(e.execCalls[0], ["insertText", false, "T"]);
  } finally { e.restore(); }
});

// ----- md snippets: { content: Markdown source, html: rendered, plain: source, type: "md" } -----
const mmeta = (id, name) => ({ ...meta(id, name), type: "md" });
const MD = () => ({ content: "# T", html: "<h1>T</h1>", plain: "# T", type: "md" });

test("md snippet: Enter writes the rendered html + the source as plain, never inserts", async () => {
  const field = new FakeEl("div");
  const e = env({ focused: field, content: MD });
  try {
    run(openPalette, [mmeta("1", "m")]);
    keydown(e, "Enter");
    await wait(50);
    assert.deepEqual(e.written, [{ types: ["text/html", "text/plain"], html: "<h1>T</h1>", plain: "# T" }]);
    assert.deepEqual(e.execCalls, []);
  } finally { e.restore(); }
});
test("md snippet: Shift+Enter and the code pill insert the Markdown source", async () => {
  const field = new FakeEl("textarea");
  field.selectionStart = 0;
  field.selectionEnd = 0;
  const e = env({ focused: field, content: MD });
  try {
    run(openPalette, [mmeta("1", "m1"), mmeta("2", "m2")]);
    const p = e.created.filter((x) => x.className === "pill");
    assert.equal(p.length, 1);
    assert.equal(p[0].textContent, "code");
    p[0].fire("click");
    await wait(50);
    assert.deepEqual(e.execCalls[0], ["insertText", false, "# T"]);
  } finally { e.restore(); }
});
test("md snippet with script and onerror: the pane shows it as text only, nothing is built from it", async () => {
  const evil = '<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">';
  Object.defineProperty(FakeEl.prototype, "innerHTML", { set() { throw new Error("innerHTML used"); }, configurable: true });
  const e = env({ content: () => ({ content: evil, html: evil, plain: evil, type: "md" }) });
  try {
    run(openPalette, [mmeta("1", "m")]);
    tog(e).fire("click");
    await wait(30);
    assert.equal(pane(e).value, evil);
    assert.deepEqual(paneButtons(e), ["Copy", "Paste as code"]);
    assert.ok(!e.created.some((x) => x.textContent.includes("<script>")));
  } finally { delete FakeEl.prototype.innerHTML; e.restore(); }
});

test("a slow search shows the spinner without touching the search text; it hides when the result arrives", async () => {
  const e = env({ search: () => new Promise((r) => setTimeout(() => r({ metas: [meta("9", "zeta")] }), 500)) });
  try {
    run(openPalette, [meta("1", "a")]);
    const input = inputEl(e);
    const spin = () => e.created.find((x) => x.className === "sp");
    assert.equal(spin().hidden, true);
    input.value = "zz";
    input.fire("input");
    await wait(250); // 150 ms debounce + 100 ms of search: not yet worth a spinner
    assert.equal(spin().hidden, true);
    await wait(150);
    assert.equal(spin().hidden, false);
    assert.equal(input.value, "zz");
    assert.equal(input.readOnly === true || input.disabled === true, false);
    await wait(400);
    assert.equal(spin().hidden, true);
  } finally { e.restore(); }
});
