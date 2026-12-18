// Attachment list under the editor: open (temporary Dropbox link in a tab), delete, drop a stale entry.
// File names are untrusted: DOM is built with createElement/textContent only.
import { attachmentRows, attachmentErrorKey } from "../lib/attachments-model.js";

export function mountAttachmentsPanel({ host, api, t, view, getState, showStatus, getSnippet = null }) {
  const list = host.querySelector("#attachmentsList");
  const hint = host.querySelector("#attachmentsHint");
  let current = null; // { id, attachments }
  let armed = null; // name of the row whose Delete is armed
  let missing = new Set(); // names found missing in Dropbox this session
  let token = 0;

  const fail = (err) => showStatus(t(attachmentErrorKey(err?.code)), true);
  const pill = (text, disabled, onclick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "cancel attpill";
    b.textContent = text;
    b.disabled = disabled;
    b.onclick = onclick;
    return b;
  };
  async function open(name) {
    try {
      const url = await api.link(current.id, name);
      try { await chrome.tabs.create({ url }); } catch { showStatus(t("attachmentOpenFailed"), true); }
    } catch (err) {
      if (err?.code === "FILE_MISSING") { missing.add(name); await render(current); return; }
      fail(err);
    }
  }
  async function del(name) {
    if (armed !== name) { armed = name; await render(current); return; }
    armed = null;
    try { await api.remove(current.id, name); } catch (err) { if (err?.code === "FILE_MISSING") missing.add(name); else fail(err); }
    await settle();
  }
  async function dropEntry(name) {
    try { await api.dropEntry(current.id, name); } catch (err) { fail(err); }
    await settle();
  }
  // The API mirrors the new manifest into the store; re-read the snippet from there when the caller gave getSnippet.
  async function settle() { await render(getSnippet ? await getSnippet(current.id) : current); }

  async function render(snippet) {
    const mine = ++token;
    if (current?.id !== snippet?.id) { armed = null; missing = new Set(); }
    current = snippet ? { id: snippet.id, attachments: snippet.attachments ?? [] } : null;
    if (!current || !current.attachments.length) { host.hidden = true; list.replaceChildren(); return; }
    const state = await getState();
    if (mine !== token) return;
    const rows = attachmentRows(current.attachments, state);
    list.replaceChildren(...rows.map((r) => {
      const li = document.createElement("li");
      const name = document.createElement("button");
      name.type = "button";
      name.className = "attname";
      name.textContent = r.name;
      name.disabled = !r.canOpen;
      name.onclick = () => open(r.name);
      const size = document.createElement("span");
      size.className = "attsize";
      size.textContent = r.sizeText;
      li.append(name, size);
      if (missing.has(r.name)) {
        const m = document.createElement("span");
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

  // Any click outside the armed Delete disarms it; so does Escape.
  document.addEventListener("click", (e) => {
    if (armed && !(e.target instanceof Element && e.target.closest(".attpill"))) { armed = null; render(current); }
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && armed) { armed = null; render(current); } });

  return { render };
}
