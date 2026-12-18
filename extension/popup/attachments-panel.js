// Attachments pane (slides in over the editor, opened by the form button): open (temporary Dropbox link in a tab), delete, drop a stale entry, add (manager window only).
// File names are untrusted: DOM is built with createElement/textContent only.
import { attachmentRows, attachmentErrorKey, attachmentsButton, formatSize } from "../lib/attachments-model.js";

export function mountAttachmentsPanel({ host, api, t, getState, showStatus, getSnippet, view = "window", busy = (fn) => fn(), sendMessage = (m) => chrome.runtime.sendMessage(m), win = window, doc = document, button = doc.querySelector?.("#attachBtn") }) {
  const list = host.querySelector("#attachmentsList");
  const hint = host.querySelector("#attachmentsHint");
  const progress = host.querySelector("#attachmentsProgress");
  const addBtn = host.querySelector("#attachmentAdd");
  const input = host.querySelector("#attachmentFile");
  const back = host.querySelector("#attachBack");
  let up = null; // running batch: { id, ctrl, rows: [{ name, pct, state, code }] }; tied to the snippet id captured at start
  let unsaved = false;
  let fails = null; // failures of the last batch: { id, rows: [{ name, code }] }; kept until the next batch, a snippet switch or Dismiss
  let current = null; // { id, attachments }
  let armTimer;
  let armed = null; // name of the row whose Delete is armed
  let missing = new Set(); // names found missing in Dropbox this session
  let token = 0;

  let open_ = false;
  const setOpen = (on) => { open_ = on; host.hidden = !on; host.inert = !on; host.setAttribute?.("aria-hidden", String(!on)); };
  const openPane = () => { if (current || unsaved) setOpen(true); };
  const closePane = () => setOpen(false);
  setOpen(false);
  if (button) button.onclick = openPane;
  if (back) back.onclick = () => { closePane(); button?.focus?.(); };

  const fail = (err) => showStatus(t(attachmentErrorKey(err?.code)), true);
  const pill = (text, disabled, onclick) => {
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "cancel attpill";
    b.textContent = text;
    b.disabled = disabled;
    b.onclick = onclick;
    return b;
  };
  const same = (snap) => !!current && current.id === snap.id; // the user may have switched snippets during an await
  async function open(name) {
    const snap = current;
    try {
      const url = await api.link(snap.id, name);
      try { await chrome.tabs.create({ url }); } catch { showStatus(t("attachmentOpenFailed"), true); }
    } catch (err) {
      if (err?.code === "FILE_MISSING") { if (same(snap)) { missing.add(name); await render(current); } return; }
      fail(err);
    }
  }
  async function del(name) {
    if (armed !== name) {
      armed = name;
      clearTimeout(armTimer);
      armTimer = setTimeout(() => { if (armed === name) { armed = null; render(current); } }, 3000);
      await render(current);
      return;
    }
    const snap = current;
    armed = null;
    clearTimeout(armTimer);
    try { await busy(() => api.remove(snap.id, name)); } catch (err) {
      if (err?.code === "FILE_MISSING") { if (same(snap)) missing.add(name); } else fail(err);
    }
    await settle(snap);
  }
  async function dropEntry(name) {
    const snap = current;
    try { await busy(() => api.dropEntry(snap.id, name)); } catch (err) { fail(err); }
    await settle(snap);
  }
  // The API mirrors the new manifest into the store; re-read the snippet from there, unless another one is open now.
  async function settle(snap) {
    if (!same(snap)) return;
    const fresh = await getSnippet(snap.id);
    if (same(snap)) await render(fresh);
  }

  // Progress rows only ever show for the snippet the batch was started on.
  const failText = (code) => (code === "MANIFEST_FAILED" ? t("attachmentManifestFailed") : t(attachmentErrorKey(code)));
  function renderProgress() {
    if (!up && fails && current?.id === fails.id) {
      progress.replaceChildren(...fails.rows.map((r) => {
        const li = doc.createElement("li");
        const name = doc.createElement("span");
        name.className = "attname";
        name.textContent = r.name;
        const why = doc.createElement("span");
        why.className = "attmissing";
        why.textContent = failText(r.code);
        li.append(name, why, pill(t("attachmentDismiss"), false, () => { fails = null; renderProgress(); }));
        return li;
      }));
      return;
    }
    if (!up || current?.id !== up.id) { progress.replaceChildren(); return; }
    progress.replaceChildren(...up.rows.map((r) => {
      const li = doc.createElement("li");
      const name = doc.createElement("span");
      name.className = "attname";
      name.textContent = r.name;
      const st = doc.createElement("span");
      st.className = r.state === "failed" ? "attmissing" : "attsize";
      st.textContent = r.state === "failed" ? failText(r.code) : t("attachmentUploading", [String(r.pct)]);
      li.append(name, st);
      if (r.state !== "done" && r.state !== "failed") li.append(pill(t("attachmentCancel"), false, () => up?.ctrl.abort()));
      return li;
    }));
  }

  const reason = (code) => t(attachmentErrorKey(code));
  async function start(files) {
    const snap = current;
    if (up || !snap || !files.length) return;
    const ctrl = new AbortController();
    const batch = { id: snap.id, ctrl, rows: files.map((f) => ({ name: f.name, pct: 0, state: "wait" })) };
    up = batch;
    fails = null;
    const onUnload = (e) => { e.preventDefault(); e.returnValue = t("attachmentLeaveWarning"); };
    win.addEventListener("beforeunload", onUnload);
    addBtn.disabled = true;
    renderProgress();
    try {
      const res = await api.add(snap.id, files, {
        signal: ctrl.signal,
        onFile: (i, phase, info) => {
          const r = batch.rows[i];
          if (!r) return;
          r.state = phase;
          if (phase === "done") r.pct = 100;
          if (phase === "failed") r.code = info?.code;
          renderProgress();
        },
        onProgress: (i, sent, total) => {
          const r = batch.rows[i];
          if (!r) return;
          r.pct = total > 0 ? Math.min(100, Math.floor((sent * 100) / total)) : 100;
          renderProgress();
        },
      });
      if (res.failed.length) fails = { id: snap.id, rows: res.failed.map((f) => ({ name: f.name, code: f.code })) };
      if (res.failed.length) showStatus(t("attachmentUploadFailed", [String(res.failed.length), reason(res.failed[0].code)]), true);
      else if (res.added.length) showStatus(t("attachmentAdded", [String(res.added.length)]), false);
    } catch (err) {
      if (err?.code === "NO_SPACE") showStatus(t("attachmentNoSpace", [formatSize(err.needed), formatSize(err.free)]), true);
      else fail(err);
    } finally {
      up = null;
      win.removeEventListener("beforeunload", onUnload);
      input.value = "";
    }
    renderProgress();
    // Re-render whatever is shown now: the same snippet from the store, or (if the user switched) its own state, so Add is re-enabled.
    if (same(snap)) await settle(snap);
    else if (current || unsaved) await render(current, { unsaved });
  }

  async function onAdd() {
    if (view !== "window") { // hand off to the manager (D21): it opens on this snippet with its pane open
      if (!current) return;
      try { await chrome.storage.session.set({ openAttachments: current.id }); } catch (e) { console.error("[attachments] session.set failed", e); } // the manager just opens without the pane
      try { await Promise.race([sendMessage({ type: "open-manager" }), new Promise((r) => setTimeout(r, 1500))]); } catch (e) { console.error("[attachments] open-manager failed", e); } // never hang the popup on the worker
      win.close();
      return;
    }
    input.click();
  }
  addBtn.onclick = onAdd;
  input.onchange = () => start([...(input.files ?? [])]);

  async function render(snippet, { unsaved: isNew = false } = {}) {
    const mine = ++token;
    if (current?.id !== snippet?.id) { armed = null; missing = new Set(); fails = null; closePane(); }
    current = snippet ? { id: snippet.id, attachments: snippet.attachments ?? [] } : null;
    unsaved = isNew && !snippet;
    if (!current && !unsaved) {
      closePane(); list.replaceChildren(); renderProgress();
      if (button) button.hidden = true;
      return;
    }
    const state = await getState();
    if (mine !== token) return;
    const rows = attachmentRows(current?.attachments ?? [], state);
    list.replaceChildren(...rows.map((r) => {
      const li = doc.createElement("li");
      const name = doc.createElement("button");
      name.type = "button";
      name.className = "attname";
      name.textContent = r.name;
      name.disabled = !r.canOpen;
      name.onclick = () => open(r.name);
      const size = doc.createElement("span");
      size.className = "attsize";
      size.textContent = r.sizeText;
      li.append(name, size);
      if (missing.has(r.name)) {
        const m = doc.createElement("span");
        m.className = "attmissing";
        m.textContent = t("attachmentFileMissing");
        li.append(m, pill(t("attachmentRemoveEntry"), !r.canDelete, () => dropEntry(r.name)));
      } else {
        const delBtn = pill(armed === r.name ? t("attachmentReally") : t("attachmentDelete"), !r.canDelete, () => del(r.name));
        if (armed === r.name) delBtn.className += " armed"; // plain className: the test DOM has no classList
        li.append(delBtn);
      }
      return li;
    }));
    hint.textContent = unsaved ? t("attachmentSaveFirst") : !state.linked ? t("attachmentsSignIn") : !state.online ? t("attachmentsOffline") : "";
    hint.hidden = !hint.textContent;
    // The toolbar button only opens the manager, so it needs no Dropbox; adding needs both online and linked (D2).
    addBtn.disabled = unsaved || !!up || (view === "window" && !(state.linked && state.online));
    renderProgress();
    if (button) {
      const b = attachmentsButton(current?.attachments.length ?? 0);
      button.textContent = b.key === "attachmentsButtonMany" ? t(b.key, [String(b.count)]) : t(b.key);
      button.hidden = false;
    }
  }

  // Any click outside the armed Delete disarms it; so does Escape (which then goes no further); with nothing armed, Escape closes the pane.
  doc.addEventListener("click", (e) => {
    if (armed && !e.target?.closest?.(".attpill")) { armed = null; render(current); }
  }, true);
  doc.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (armed) {
      e.preventDefault();
      e.stopPropagation();
      armed = null;
      render(current);
    } else if (open_ && !doc.querySelector?.(".modalback:not([hidden]), .promptrow:not([hidden])")) { // a modal or the inline confirm prompt takes its own Esc first
      e.preventDefault();
      e.stopPropagation();
      closePane();
      button?.focus?.();
    }
  }, true);

  return { render, isUploading: () => !!up, openPane, closePane, isOpen: () => open_ };
}
