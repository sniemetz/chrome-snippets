import { test } from "node:test";
import assert from "node:assert/strict";
import { FakeEl } from "./helpers/fake-toolbar-dom.js";
import { mountAttachmentsPanel } from "../extension/popup/attachments-panel.js";

function setup({ api = {}, snippets = {} } = {}) {
  const host = new FakeEl("section");
  const list = new FakeEl("ul"), hint = new FakeEl("div");
  host.querySelector = (sel) => (sel === "#attachmentsList" ? list : hint);
  const docL = {};
  const doc = {
    createElement: (t) => new FakeEl(t),
    addEventListener: (type, f) => { (docL[type] ??= []).push(f); },
  };
  const fire = (type, ev) => { const e = { key: "", target: null, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...ev }; for (const f of docL[type] ?? []) f(e); return e; };
  const status = [];
  const p = mountAttachmentsPanel({
    host, api, t: (k) => k, doc, showStatus: (x, err) => status.push([x, err]),
    getState: async () => ({ linked: true, online: true }), getSnippet: async (id) => snippets[id],
  });
  const rows = () => list.children;
  const pill = (i) => rows()[i].children.find((c) => c.className.includes("attpill"));
  return { p, host, rows, pill, fire, status, list };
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
