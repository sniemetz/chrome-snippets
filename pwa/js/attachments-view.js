// Attachment list of the open snippet (detail view): open, delete (two clicks), drop a stale entry, add files with per-file progress.
// File names are untrusted: DOM is built with createElement/textContent only. State lives per host element so the
// owner can re-render (after the snippet reloads) without losing an armed Delete, progress rows or failures.
import { attachmentRows, formatSize } from "../lib/attachments-model.js";

const ARM_MS = 3000;
const states = new WeakMap();

// The literal t() calls keep the string guard able to see every key.
export function attachmentText(t, code, extra = {}) {
  switch (code) {
    case "OFFLINE": return t("attachmentErrorOffline");
    case "NOT_LINKED": return t("attachmentErrorNotLinked");
    case "FILE_MISSING": return t("attachmentErrorFileMissing");
    case "SNIPPET_GONE": return t("attachmentErrorSnippetGone");
    case "MANIFEST_FAILED": return t("attachmentErrorManifestFailed");
    case "NO_SPACE": return extra.needed !== undefined ? t("attachmentNoSpace", { needed: formatSize(extra.needed), free: formatSize(extra.free) }) : t("attachmentErrorNoSpace");
    case "UPLOAD_FAILED": return t("attachmentErrorUploadFailed");
    case "ABORTED": return t("attachmentErrorAborted");
    default: return t("attachmentErrorGeneric");
  }
}

// opts: { snippet, api (createAttachments), linked, online, t, toast, onChange(), busy(fn) (veil around a delete), doc, win }
export function renderAttachments(host, opts) {
  let st = states.get(host);
  if (!st) { st = { id: null, armed: null, armTimer: null, missing: new Set(), up: null, fails: null }; states.set(host, st); }
  if (st.id !== opts.snippet.id) { st.id = opts.snippet.id; st.armed = null; st.missing = new Set(); st.fails = null; }
  st.opts = opts;
  draw(host, st);
}

function draw(host, st) {
  const { snippet, linked, online, t, doc = document } = st.opts;
  const can = !!linked && !!online;
  const mk = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const button = (text, disabled, onclick, cls = "") => {
    const b = mk("button", cls, text);
    b.type = "button";
    b.disabled = disabled;
    b.onclick = onclick;
    return b;
  };
  const redraw = () => draw(host, st);

  const rows = attachmentRows(snippet.attachments ?? [], { linked, online }).map((r) => {
    const li = mk("li", "attrow");
    li.append(button(r.name, !r.canOpen, () => open(st, r.name, redraw), "attname"), mk("span", "note", r.sizeText));
    if (st.missing.has(r.name)) {
      li.append(mk("span", "attmissing", t("attachmentFileMissing")), button(t("attachmentRemoveEntry"), !r.canDelete, () => dropEntry(st, r.name, redraw)));
    } else {
      li.append(button(st.armed === r.name ? t("attachmentReally") : t("attachmentDelete"), !r.canDelete, () => del(st, r.name, redraw), st.armed === r.name ? "danger armed" : "danger"));
    }
    return li;
  });

  const progress = mk("ul", "attlist");
  if (st.up && st.up.id === snippet.id) { // a running batch only shows under the snippet it was started on
    for (const r of st.up.rows) {
      const li = mk("li", "attrow");
      li.append(mk("span", "attname", r.name),
        mk("span", r.state === "failed" ? "attmissing" : "note", r.state === "failed" ? failText(t, r.code) : t("attachmentUploading", { pct: r.pct })));
      if (r.state !== "done" && r.state !== "failed") li.append(button(t("attachmentCancel"), false, () => st.up?.ctrl.abort()));
      progress.append(li);
    }
  } else if (st.fails && st.fails.id === snippet.id) {
    for (const r of st.fails.rows) {
      const li = mk("li", "attrow");
      li.append(mk("span", "attname", r.name), mk("span", "attmissing", failText(t, r.code)),
        button(t("attachmentDismiss"), false, () => { st.fails = null; redraw(); }));
      progress.append(li);
    }
  }

  const input = mk("input");
  input.type = "file";
  input.multiple = true;
  input.hidden = true;
  input.onchange = () => start(st, [...(input.files ?? [])], input, redraw);
  const add = button(t("attachmentAdd"), !can || !!st.up, () => input.click());
  const hint = !linked ? t("attachmentsSignIn") : !online ? t("attachmentsOffline") : "";

  const list = mk("ul", "attlist");
  list.append(...rows);
  if (!rows.length) list.append(mk("li", "note", t("attachmentsNone")));
  host.replaceChildren(mk("h3", "", t("attachmentsTitle")), list, progress, add, input);
  if (hint) host.append(mk("p", "note", hint));
}

const failText = (t, code) => (code === "MANIFEST_FAILED" ? t("attachmentManifestFailed") : attachmentText(t, code));

function fail(st, err) { st.opts.toast(attachmentText(st.opts.t, err?.code, err)); }

async function open(st, name, redraw) {
  const { api, snippet, win = window, t, toast } = st.opts;
  // The blank window is opened synchronously inside the tap (browsers block window.open after an await) and sent to the link later.
  let w = null;
  try { w = win.open("", "_blank"); } catch { /* blocked */ }
  const giveUp = () => { try { w?.close(); } catch { /* already gone */ } };
  if (!w) { toast(t("attachmentOpenFailed")); return; }
  try {
    const url = await api.link(snippet.id, name);
    w.opener = null;
    w.location = url;
  } catch (err) {
    giveUp();
    if (err?.code === "FILE_MISSING") { if (st.id === snippet.id) { st.missing.add(name); redraw(); } return; }
    fail(st, err);
  }
}

async function del(st, name, redraw) {
  clearTimeout(st.armTimer);
  if (st.armed !== name) {
    st.armed = name;
    st.armTimer = setTimeout(() => { if (st.armed === name) { st.armed = null; redraw(); } }, ARM_MS);
    st.armTimer.unref?.();
    redraw();
    return;
  }
  const { api, snippet } = st.opts;
  st.armed = null;
  const busy = st.opts.busy ?? ((fn) => fn());
  try { await busy(() => api.remove(snippet.id, name)); } catch (err) {
    if (err?.code === "FILE_MISSING") { if (st.id === snippet.id) st.missing.add(name); } else fail(st, err);
  }
  await settle(st, snippet.id, redraw);
}

async function dropEntry(st, name, redraw) {
  const { api, snippet } = st.opts;
  const busy = st.opts.busy ?? ((fn) => fn());
  try { await busy(() => api.dropEntry(snippet.id, name)); } catch (err) { fail(st, err); }
  await settle(st, snippet.id, redraw);
}

// The API has mirrored the new manifest into the store: let the owner re-read the snippet and render again.
async function settle(st, id, redraw) {
  await st.opts.onChange?.(id);
  redraw();
}

async function start(st, files, input, redraw) {
  const { api, snippet, t, toast, win = window } = st.opts;
  if (st.up || !files.length) return;
  const ctrl = new AbortController();
  const batch = { id: snippet.id, ctrl, rows: files.map((f) => ({ name: f.name, pct: 0, state: "wait" })) };
  st.up = batch;
  st.fails = null;
  const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
  win.addEventListener("beforeunload", warn);
  redraw();
  try {
    const res = await api.add(snippet.id, files, {
      signal: ctrl.signal,
      onFile: (i, phase, info) => {
        const r = batch.rows[i];
        if (!r) return;
        r.state = phase;
        if (phase === "done") r.pct = 100;
        if (phase === "failed") r.code = info?.code;
        redraw();
      },
      onProgress: (i, sent, total) => {
        const r = batch.rows[i];
        if (!r) return;
        r.pct = total > 0 ? Math.min(100, Math.floor((sent * 100) / total)) : 100;
        redraw();
      },
    });
    if (res.failed.length) {
      st.fails = { id: snippet.id, rows: res.failed.map((f) => ({ name: f.name, code: f.code })) };
      toast(t("attachmentUploadFailed", { n: res.failed.length, reason: attachmentText(t, res.failed[0].code) }));
    } else if (res.added.length) toast(t("attachmentAdded", { n: res.added.length }));
  } catch (err) {
    fail(st, err);
  } finally {
    st.up = null;
    win.removeEventListener("beforeunload", warn);
    input.value = "";
  }
  await settle(st, snippet.id, redraw);
}
