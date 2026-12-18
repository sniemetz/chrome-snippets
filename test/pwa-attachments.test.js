import { test } from "node:test";
import assert from "node:assert/strict";
import { renderAttachments, attachmentText } from "../pwa/js/attachments-view.js";
import { t } from "../pwa/js/strings.js";

// Minimal DOM: elements are plain objects; click() runs onclick.
function fakeDoc() {
  const el = (tag) => ({
    tag, children: [], className: "", textContent: "", disabled: false, hidden: false, type: "", value: "", files: [],
    append(...k) { this.children.push(...k); }, replaceChildren(...k) { this.children = k; },
    setAttribute(k, v) { this[k] = v; }, click() { if (!this.disabled) return this.onclick?.(); },
  });
  return { createElement: el };
}
const walk = (n, out = []) => { out.push(n); for (const c of n.children ?? []) walk(c, out); return out; };
const texts = (host) => walk(host).map((n) => n.textContent).filter(Boolean);
const buttons = (host) => walk(host).filter((n) => n.tag === "button");
const btn = (host, label) => buttons(host).find((b) => b.textContent === label);
const snippet = (names = ["a.pdf"]) => ({ id: "s1", attachments: names.map((name, i) => ({ name, id: `id:${i}`, size: 2048 })) });
const setup = (over = {}) => {
  const calls = [];
  const api = {
    link: async (...a) => { calls.push(["link", ...a]); return "https://dl.example/x"; },
    remove: async (...a) => { calls.push(["remove", ...a]); },
    dropEntry: async (...a) => { calls.push(["dropEntry", ...a]); },
    add: async (...a) => { calls.push(["add", ...a]); return { added: [], failed: [] }; },
    ...over.api,
  };
  const host = { children: [], replaceChildren(...k) { this.children = k; }, append(...k) { this.children.push(...k); } };
  const opened = [], toasts = [];
  const opts = { snippet: snippet(), api, linked: true, online: true, t, toast: (m) => toasts.push(m), doc: fakeDoc(), win: { open: (u) => { const w = { closed: false, location: "", opener: "set", close() { this.closed = true; } }; opened.push(w); return over.noWindow ? null : w; }, addEventListener() {}, removeEventListener() {} }, onChange: async () => {}, ...over.opts };
  return { host, api, calls, opened, toasts, opts, render: (o = {}) => renderAttachments(host, { ...opts, ...o }) };
};

test("names render as text, never markup", () => {
  const s = setup({ opts: { snippet: snippet(["<b>x</b>.pdf"]) } });
  s.render();
  assert.ok(texts(s.host).includes("<b>x</b>.pdf"));
  assert.ok(!walk(s.host).some((n) => n.tag === "b"));
  assert.ok(texts(s.host).includes("2.0 KB"));
});

test("Delete becomes Really? on the first click and removes on the second", async () => {
  const s = setup();
  s.render();
  await btn(s.host, "Delete").onclick();
  assert.deepEqual(s.calls, []);
  assert.ok(btn(s.host, "Really?"));
  await btn(s.host, "Really?").onclick();
  assert.deepEqual(s.calls, [["remove", "s1", "a.pdf"]]);
});

test("Delete is disabled and a hint shows when offline or not linked", () => {
  const off = setup({ opts: { online: false } });
  off.render();
  assert.equal(btn(off.host, "Delete").disabled, true);
  assert.ok(texts(off.host).includes(t("attachmentsOffline")));
  const out = setup({ opts: { linked: false } });
  out.render();
  assert.equal(btn(out.host, t("attachmentAdd")).disabled, true);
  assert.ok(texts(out.host).includes(t("attachmentsSignIn")));
});

test("opening: a blank window is opened in the tap, then sent to the temporary link", async () => {
  const s = setup();
  s.render();
  const p = btn(s.host, "a.pdf").onclick();
  assert.equal(s.opened.length, 1, "window.open ran before the await");
  await p;
  assert.deepEqual(s.calls, [["link", "s1", "a.pdf"]]);
  assert.equal(s.opened[0].location, "https://dl.example/x");
  assert.equal(s.opened[0].opener, null, "the opened tab cannot reach back");
  assert.equal(s.opened[0].closed, false);
});

test("opening: a blocked window toasts and asks for no link", async () => {
  const s = setup({ noWindow: true });
  s.render();
  await btn(s.host, "a.pdf").onclick();
  assert.deepEqual(s.toasts, [t("attachmentOpenFailed")]);
  assert.deepEqual(s.calls, []);
});

test("opening: a failed link closes the blank window and toasts", async () => {
  const s = setup({ api: { link: async () => { throw Object.assign(new Error("x"), { code: "OFFLINE" }); } } });
  s.render();
  await btn(s.host, "a.pdf").onclick();
  assert.equal(s.opened[0].closed, true);
  assert.deepEqual(s.toasts, [t("attachmentErrorOffline")]);
});

test("switching snippets mid-upload: progress and failures show only under their own snippet", async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const s = setup({ api: { add: async (id, files, hooks) => {
    hooks.onFile(0, "start");
    await gate;
    hooks.onFile(0, "failed", { code: "UPLOAD_FAILED" });
    return { added: [], failed: [{ name: files[0].name, code: "UPLOAD_FAILED" }] };
  } } });
  s.render();
  const input = walk(s.host).find((n) => n.tag === "input");
  input.files = [{ name: "p.jpg", size: 10 }];
  const done = input.onchange();
  assert.ok(texts(s.host).includes("p.jpg"));
  s.render({ snippet: { id: "s2", attachments: [] } });
  assert.ok(!texts(s.host).includes("p.jpg"), "no progress under the other snippet");
  release();
  await done;
  assert.ok(!texts(s.host).includes("p.jpg"), "no failure rows under the other snippet");
  assert.ok(!texts(s.host).includes(t("attachmentErrorUploadFailed")));
});

test("a missing file shows a notice and Remove entry drops the stale entry", async () => {
  const s = setup({ api: { link: async () => { throw Object.assign(new Error("x"), { code: "FILE_MISSING" }); } } });
  s.render();
  await btn(s.host, "a.pdf").onclick();
  assert.ok(texts(s.host).includes(t("attachmentFileMissing")));
  await btn(s.host, t("attachmentRemoveEntry")).onclick();
  assert.deepEqual(s.calls, [["dropEntry", "s1", "a.pdf"]]);
});

test("a failed action toasts the mapped message", async () => {
  const s = setup({ api: { remove: async () => { throw Object.assign(new Error("x"), { code: "OFFLINE" }); } } });
  s.render();
  await btn(s.host, "Delete").onclick();
  await btn(s.host, "Really?").onclick();
  assert.deepEqual(s.toasts, [t("attachmentErrorOffline")]);
});

test("adding shows per-file progress, then failures stay visible until dismissed", async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const s = setup({ api: { add: async (id, files, hooks) => {
    hooks.onFile(0, "start"); hooks.onProgress(0, 50, 100);
    await gate;
    hooks.onFile(0, "failed", { code: "UPLOAD_FAILED" });
    return { added: [], failed: [{ name: files[0].name, code: "UPLOAD_FAILED" }] };
  } } });
  s.render();
  const input = walk(s.host).find((n) => n.tag === "input");
  assert.equal(input.type, "file");
  assert.equal(input.multiple, true);
  input.files = [{ name: "p.jpg", size: 10 }];
  const done = input.onchange();
  assert.ok(texts(s.host).includes("p.jpg"));
  assert.ok(texts(s.host).includes(t("attachmentUploading", { pct: 50 })));
  assert.equal(btn(s.host, t("attachmentAdd")).disabled, true);
  release();
  await done;
  assert.ok(texts(s.host).includes(t("attachmentErrorUploadFailed")));
  await btn(s.host, t("attachmentDismiss")).onclick();
  assert.ok(!texts(s.host).includes(t("attachmentErrorUploadFailed")));
});

test("NO_SPACE for the whole batch is reported with sizes", async () => {
  const s = setup({ api: { add: async () => { throw Object.assign(new Error("x"), { code: "NO_SPACE", needed: 3000, free: 1024 }); } } });
  s.render();
  const input = walk(s.host).find((n) => n.tag === "input");
  input.files = [{ name: "p.jpg", size: 3000 }];
  await input.onchange();
  assert.deepEqual(s.toasts, [t("attachmentNoSpace", { needed: "2.9 KB", free: "1.0 KB" })]);
});

test("every attachment error code has a message", () => {
  for (const c of ["UPLOAD_FAILED", "MANIFEST_FAILED", "ABORTED", "NO_SPACE", "OFFLINE", "NOT_LINKED", "SNIPPET_GONE", "FILE_MISSING", "weird"]) assert.ok(attachmentText(t, c));
});
