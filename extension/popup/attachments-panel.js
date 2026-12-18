// Attachment list under the editor: open (temporary Dropbox link in a tab), delete, drop a stale entry.
// File names are untrusted: DOM is built with createElement/textContent only.
import { attachmentRows, attachmentErrorKey } from "../lib/attachments-model.js";

export function mountAttachmentsPanel({ host, api, t, getState, showStatus, getSnippet, doc = document }) {
  const list = host.querySelector("#attachmentsList");
  const hint = host.querySelector("#attachmentsHint");
  let current = null; // { id, attachments }
  let armed = null; // name of the row whose Delete is armed
  let missing = new Set(); // names found missing in Dropbox this session
  let token = 0;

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
    if (armed !== name) { armed = name; await render(current); return; }
    const snap = current;
    armed = null;
    try { await api.remove(snap.id, name); } catch (err) {
      if (err?.code === "FILE_MISSING") { if (same(snap)) missing.add(name); } else fail(err);
    }
    await settle(snap);
  }
  async function dropEntry(name) {
    const snap = current;
    try { await api.dropEntry(snap.id, name); } catch (err) { fail(err); }
    await settle(snap);
  }
  // The API mirrors the new manifest into the store; re-read the snippet from there, unless another one is open now.
  async function settle(snap) {
    if (!same(snap)) return;
    const fresh = await getSnippet(snap.id);
    if (same(snap)) await render(fresh);
  }

  async function render(snippet) {
    const mine = ++token;
    if (current?.id !== snippet?.id) { armed = null; missing = new Set(); }
    current = snippet ? { id: snippet.id, attachments: snippet.attachments ?? [] } : null;
    if (!current || !current.attachments.length) { host.hidden = true; list.replaceChildren(); return; }
    const state = await getState();
    if (mine !== token) return;
    const rows = attachmentRows(current.attachments, state);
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
        li.append(pill(armed === r.name ? t("attachmentReally") : t("attachmentDelete"), !r.canDelete, () => del(r.name)));
      }
      return li;
    }));
    hint.textContent = !state.linked ? t("attachmentsSignIn") : !state.online ? t("attachmentsOffline") : "";
    hint.hidden = !hint.textContent;
    host.hidden = false;
  }

  // Any click outside the armed Delete disarms it; so does Escape (which then goes no further).
  doc.addEventListener("click", (e) => {
    if (armed && !e.target?.closest?.(".attpill")) { armed = null; render(current); }
  }, true);
  doc.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !armed) return;
    e.preventDefault();
    e.stopPropagation();
    armed = null;
    render(current);
  }, true);

  return { render };
}
