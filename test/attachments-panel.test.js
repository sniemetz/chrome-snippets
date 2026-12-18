import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeEl } from "./helpers/fake-toolbar-dom.js";
import { mountAttachmentsPanel } from "../extension/popup/attachments-panel.js";

function setup({ api = {}, snippets = {}, view = "window", state = { linked: true, online: true }, send = async () => {}, win } = {}) {
  const host = new FakeEl("section");
  const list = new FakeEl("ul"), hint = new FakeEl("div"), prog = new FakeEl("ul"), addBtn = new FakeEl("button"), input = new FakeEl("input");
  const back = new FakeEl("button"), button = new FakeEl("button");
  const byId = { "#attachBack": back, "#attachmentsList": list, "#attachmentsHint": hint, "#attachmentsProgress": prog, "#attachmentAdd": addBtn, "#attachmentFile": input };
  host.querySelector = (sel) => byId[sel];
  const winL = {}, order = [];
  const win_ = win ?? { close: () => order.push("close"), addEventListener: (ty, f) => { (winL[ty] ??= []).push(f); }, removeEventListener: (ty, f) => { winL[ty] = (winL[ty] ?? []).filter((x) => x !== f); } };
  const docL = {};
  const doc = {
    createElement: (t) => new FakeEl(t),
    addEventListener: (type, f) => { (docL[type] ??= []).push(f); },
  };
  const fire = (type, ev) => { const e = { key: "", target: null, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...ev }; for (const f of docL[type] ?? []) f(e); return e; };
  const status = [];
  const p = mountAttachmentsPanel({
    host, api, t: (k, subs) => (subs ? `${k}:${[].concat(subs).join("|")}` : k), doc, win: win_, view, sendMessage: async (m) => { order.push(m.type); return send(m); }, button,
    showStatus: (x, err) => status.push([x, err]),
    getState: async () => state, getSnippet: async (id) => snippets[id],
  });
  const rows = () => list.children;
  const pill = (i) => rows()[i].children.find((c) => c.className.includes("attpill"));
  return { p, host, back, button, order, rows, pill, fire, status, list, prog, addBtn, input, winL };
}
const A = { id: "a", attachments: [{ name: "x.pdf", id: "1", size: 1 }] };
const B = { id: "b", attachments: [{ name: "x.pdf", id: "2", size: 1 }] };
const tick = () => new Promise((r) => setImmediate(r));

test("Delete arms to Really? and an outside click disarms", async () => {
  const s = setup();
  await s.p.render(A);
  s.pill(0).onclick();
  await tick();
  assert.equal(s.pill(0).textContent, "attachmentReally");
  s.fire("click", { target: new FakeEl("body") });
  await tick();
  assert.equal(s.pill(0).textContent, "attachmentDelete");
});

test("Esc disarms and stops propagation; unarmed Esc is left alone", async () => {
  const s = setup();
  await s.p.render(A);
  let e = s.fire("keydown", { key: "Escape" });
  assert.equal(e.stopped, false);
  assert.equal(e.prevented, false);
  s.pill(0).onclick();
  await tick();
  e = s.fire("keydown", { key: "Escape" });
  assert.ok(e.stopped && e.prevented);
  await tick();
  assert.equal(s.pill(0).textContent, "attachmentDelete");
});

test("render(null) during a pending remove: no exception, nothing rendered afterwards", async () => {
  let done;
  const s = setup({ api: { remove: () => new Promise((r) => { done = r; }) }, snippets: { a: { id: "a", attachments: [] } } });
  await s.p.render(A);
  s.pill(0).onclick(); await tick();
  const pending = s.pill(0).onclick();
  await s.p.render(null);
  done();
  await pending;
  await tick();
  assert.equal(s.host.hidden, true);
  assert.equal(s.rows().length, 0);
});

test("a late FILE_MISSING from the previous snippet does not mark the same-named row of the new one", async () => {
  let fail;
  const s = setup({ api: { link: () => new Promise((_, rej) => { fail = rej; }) } });
  await s.p.render(A);
  s.rows()[0].children[0].onclick();
  await s.p.render(B);
  fail({ code: "FILE_MISSING" });
  await tick();
  assert.equal(s.rows()[0].children.some((c) => c.className === "attmissing"), false);
});

// ---- Task 7: add flow ----
const file = (name) => ({ name, size: 5 });
const noAtt = { id: "a", attachments: [] };
const pick = (s, files) => { s.input.files = files; return s.input.onchange({ target: s.input }); };

test("empty list in the manager shows the panel with the Add button; toolbar too (button opens the manager)", async () => {
  for (const view of ["window", "toolbar"]) {
    const s = setup({ view });
    await s.p.render(noAtt);
    assert.equal(s.button.hidden, false, view);
    assert.equal(s.addBtn.disabled, false, view);
  }
});

test("window view: Add opens the picker; picked files go to api.add with progress rows", async () => {
  let opts, done;
  const api = { add: (id, files, o) => { opts = o; return new Promise((r) => { done = r; }); } };
  const s = setup({ api, snippets: { a: { id: "a", attachments: [{ name: "f.pdf", id: "1", size: 5 }] } } });
  await s.p.render(noAtt);
  let clicked = 0; s.input.click = () => clicked++;
  s.addBtn.onclick();
  assert.equal(clicked, 1);
  const files = [file("f.pdf"), file("g.pdf")];
  const run = pick(s, files);
  await tick();
  assert.equal(s.p.isUploading(), true);
  assert.equal(s.prog.children.length, 2);
  assert.equal(s.addBtn.disabled, true);
  assert.equal(s.winL.beforeunload.length, 1);
  opts.onProgress(1, 50, 100);
  assert.match(s.prog.children[1].children.map((c) => c.textContent).join(" "), /attachmentUploading:50/);
  assert.ok(s.prog.children[0].children.some((c) => c.textContent === "g.pdf" || c.textContent === "f.pdf"));
  done({ added: [files[0]], failed: [] });
  await run; await tick();
  assert.equal(s.p.isUploading(), false);
  assert.equal(s.prog.children.length, 0);
  assert.equal(s.addBtn.disabled, false);
  assert.equal(s.winL.beforeunload.length, 0);
  assert.equal(s.rows().length, 1);
  assert.deepEqual(s.status.at(-1), ["attachmentAdded:1", false]);
});

test("beforeunload handler prevents unload while uploading and is removed after a rejection", async () => {
  let rej;
  const s = setup({ api: { add: () => new Promise((_, r) => { rej = r; }) } });
  await s.p.render(noAtt);
  const run = pick(s, [file("f")]);
  await tick();
  const ev = { prevented: false, preventDefault() { this.prevented = true; } };
  s.winL.beforeunload[0](ev);
  assert.equal(ev.prevented, true);
  assert.equal(ev.returnValue, "attachmentLeaveWarning");
  rej({ code: "OFFLINE" });
  await run; await tick();
  assert.equal(s.winL.beforeunload.length, 0);
  assert.equal(s.p.isUploading(), false);
  assert.deepEqual(s.status.at(-1), ["attachmentErrorOffline", true]);
});

test("NO_SPACE rejection shows needed and free sizes", async () => {
  const s = setup({ api: { add: async () => { throw { code: "NO_SPACE", needed: 3 * 1024 * 1024, free: 1024 } ; } } });
  await s.p.render(noAtt);
  await pick(s, [file("big")]); await tick();
  assert.deepEqual(s.status.at(-1), ["attachmentNoSpace:3.0 MB|1.0 KB", true]);
});

test("partial failure: summary names the count and the mapped reason of the first failure", async () => {
  const s = setup({ api: { add: async () => ({ added: [], failed: [{ name: "a", code: "UPLOAD_FAILED" }, { name: "b", code: "ABORTED" }] }) } });
  await s.p.render(noAtt);
  await pick(s, [file("a"), file("b")]); await tick();
  assert.deepEqual(s.status.at(-1), ["attachmentUploadFailed:2|attachmentErrorUploadFailed", true]);
});

test("Cancel aborts the batch signal", async () => {
  let sig;
  const s = setup({ api: { add: (id, f, o) => { sig = o.signal; return new Promise(() => {}); } } });
  await s.p.render(noAtt);
  pick(s, [file("a")]); await tick();
  const cancel = s.prog.children[0].children.find((c) => c.className.includes("attpill"));
  cancel.onclick();
  assert.equal(sig.aborted, true);
});

test("toolbar view: Add stores the hand-off id, opens the manager, then closes; never calls api.add", async () => {
  let called = 0;
  const set = [];
  globalThis.chrome = { storage: { session: { set: async (o) => { set.push(o); s.order.push("set"); } } } };
  const s = setup({ view: "toolbar", api: { add: () => { called++; } } });
  await s.p.render(noAtt);
  await s.addBtn.onclick();
  assert.deepEqual(set, [{ openAttachments: "a" }]);
  assert.deepEqual(s.order, ["set", "open-manager", "close"]);
  assert.equal(called, 0);
  delete globalThis.chrome;
});

test("the form button shows Add, One or Many and opens and closes the pane", async () => {
  const s = setup();
  await s.p.render(noAtt);
  assert.equal(s.button.textContent, "attachmentsButtonAdd");
  await s.p.render({ id: "a", attachments: [{ name: "x", id: "1", size: 1 }, { name: "y", id: "2", size: 1 }] });
  assert.equal(s.button.textContent, "attachmentsButtonMany:2");
  assert.equal(s.p.isOpen(), false);
  s.button.onclick();
  assert.equal(s.p.isOpen(), true);
  assert.equal(s.host.hidden, false);
  s.back.onclick();
  assert.equal(s.p.isOpen(), false);
  assert.equal(s.host.hidden, true);
});

test("Esc closes an open pane when nothing is armed; switching snippets closes it", async () => {
  const s = setup();
  await s.p.render(A);
  s.p.openPane();
  const e = s.fire("keydown", { key: "Escape" });
  assert.ok(e.stopped && e.prevented);
  assert.equal(s.p.isOpen(), false);
  s.p.openPane();
  await s.p.render(B);
  assert.equal(s.p.isOpen(), false);
});

test("Add is disabled with a hint when offline, unlinked or unsaved (window view)", async () => {
  let s = setup({ state: { linked: true, online: false } });
  await s.p.render(noAtt);
  assert.equal(s.addBtn.disabled, true);
  s = setup({ state: { linked: false, online: true } });
  await s.p.render(noAtt);
  assert.equal(s.addBtn.disabled, true);
  s = setup();
  await s.p.render(null, { unsaved: true });
  assert.equal(s.button.hidden, false);
  assert.equal(s.addBtn.disabled, true);
  assert.equal(s.host.querySelector("#attachmentsHint").textContent, "attachmentSaveFirst");
});

test("a late onProgress after switching snippets renders nothing into the new snippet", async () => {
  let opts, done;
  const s = setup({ api: { add: (id, f, o) => { opts = o; return new Promise((r) => { done = r; }); } }, snippets: { a: A, b: B } });
  await s.p.render(noAtt);
  const run = pick(s, [file("f")]); await tick();
  await s.p.render(B);
  assert.equal(s.prog.children.length, 0);
  opts.onProgress(0, 10, 100);
  opts.onFile(0, "done", {});
  assert.equal(s.prog.children.length, 0);
  assert.equal(s.rows()[0].children[1].textContent, "1 B");
  done({ added: [], failed: [] });
  await run; await tick();
  assert.equal(s.rows().length, 1);
  assert.equal(s.rows()[0].children[0].textContent, "x.pdf");
  assert.equal(s.winL.beforeunload.length, 0);
});

// ---- fix round 1 ----
test("Add is re-enabled for the shown snippet when a batch ends after switching snippets", async () => {
  let done;
  const s = setup({ api: { add: () => new Promise((r) => { done = r; }) }, snippets: { a: noAtt, b: B } });
  await s.p.render(noAtt);
  const run = pick(s, [file("f")]); await tick();
  await s.p.render(B);
  assert.equal(s.addBtn.disabled, true);
  done({ added: [], failed: [] });
  await run; await tick();
  assert.equal(s.addBtn.disabled, false);
});

test("failed files stay visible after the batch with their reasons until snippet switch or Dismiss", async () => {
  const res = { added: [{ name: "ok.pdf" }], failed: [{ name: "u.pdf", code: "UPLOAD_FAILED" }, { name: "m.pdf", code: "MANIFEST_FAILED" }] };
  const after = { id: "a", attachments: [{ name: "ok.pdf", id: "9", size: 1 }] };
  const s = setup({ api: { add: async () => res }, snippets: { a: after, b: B } });
  const text = () => s.prog.children.map((li) => li.children.map((c) => c.textContent).join("|"));
  await s.p.render(noAtt);
  await pick(s, [file("ok.pdf"), file("u.pdf"), file("m.pdf")]); await tick();
  assert.deepEqual(text(), ["u.pdf|attachmentErrorUploadFailed|attachmentDismiss", "m.pdf|attachmentManifestFailed|attachmentDismiss"]);
  assert.equal(s.rows().length, 1);
  assert.equal(s.rows()[0].children[0].textContent, "ok.pdf");
  s.prog.children[0].children.at(-1).onclick();
  assert.equal(s.prog.children.length, 0);
  // switching clears
  await pick(s, [file("u.pdf")]); await tick();
  assert.equal(s.prog.children.length, 2);
  await s.p.render(B);
  assert.equal(s.prog.children.length, 0);
  await s.p.render(after);
  assert.equal(s.prog.children.length, 0);
});

test("mounts without an explicit button (popup.js passes none) and finds #attachBtn in the document", async () => {
  const btn = new FakeEl("button");
  const host = new FakeEl("section");
  const els = { "#attachBack": new FakeEl("button"), "#attachmentsList": new FakeEl("ul"), "#attachmentsHint": new FakeEl("div"), "#attachmentsProgress": new FakeEl("ul"), "#attachmentAdd": new FakeEl("button"), "#attachmentFile": new FakeEl("input") };
  host.querySelector = (sel) => els[sel];
  const doc = { createElement: (t) => new FakeEl(t), addEventListener() {}, querySelector: (sel) => (sel === "#attachBtn" ? btn : null) };
  const p = mountAttachmentsPanel({ host, api: {}, t: (k) => k, doc, win: {}, showStatus() {}, getState: async () => ({ linked: true, online: true }), getSnippet: async () => null });
  await p.render({ id: "a", attachments: [] });
  assert.equal(btn.hidden, false);
  btn.onclick();
  assert.equal(p.isOpen(), true);
});

test("opening Tags or Sync (setEditor none -> render(null)) closes an open pane", async () => {
  const s = setup();
  await s.p.render(A);
  s.p.openPane();
  await s.p.render(null);
  assert.equal(s.p.isOpen(), false);
  assert.equal(s.host.hidden, true);
});
