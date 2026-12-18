import { syncBusy, syncButtonView, signinPending } from "../lib/sync-view.js";
import { createStore, StoreError } from "../lib/store.js";
import { allTags, normalizeTags, suggestTags } from "../lib/tags.js";
import { freeName } from "../lib/name-clash.js";
import { formDirty } from "../lib/dirty.js";
import { normalizeType } from "../lib/snippet-type.js";
import { capturePaste } from "../lib/html-capture.js";
import { createRichEditor } from "../lib/rich-editor.js";
import { convertContent, switchNotice } from "../lib/type-convert.js";
import { contentForType } from "../lib/add-selection.js";
import { createMdToolbar } from "../lib/md-toolbar.js";
import { createHtmlToolbar } from "../lib/html-toolbar.js";
import { flavours } from "../lib/flavours.js";
import { createMaximizer } from "../lib/window-size.js";
import { largeWarning } from "../lib/limits.js";
import { classifyExternalChange } from "../lib/editor-sync.js";
import { editorUi, escapeAction, copyButtons, maxButton } from "../lib/editor-ui.js";
import { t, applyI18n } from "../lib/i18n.js";
import { STORE_ERROR_KEYS } from "../lib/store-errors.js";
import { viewFromSearch } from "../lib/view.js";
import { tagsText, rowCopyTip } from "../lib/list-row.js";
import { mountDataMenu } from "./data-menu.js";
import { copyWithFeedback, copyTextWithFeedback, copyHtmlWithFeedback, cancelFlash } from "./copy.js";
import { mountTagsPanel } from "./tags-panel.js";
import { mountSyncPanel } from "./sync-panel.js";
import { createSyncState, needsAttention } from "../lib/sync-state.js";
import { createAttachments, AttachmentError } from "../lib/attachments.js";
import { deletePlan, attachmentErrorKey, parseOpenAttachments } from "../lib/attachments-model.js";
import { createDropbox } from "../lib/dropbox.js";
import { createDropboxAuth } from "../lib/dropbox-auth.js";
import { DROPBOX_APP_KEY } from "../lib/dropbox-config.js";
import { mountAttachmentsPanel } from "./attachments-panel.js";

const $ = (id) => document.getElementById(id);
const view = viewFromSearch(location.search);
// Only the manager window can be resized; the toolbar popup has a fixed size.
const maximizer = view === "window" ? createMaximizer({ windows: chrome.windows, screen: window.screen }) : null;
document.body.dataset.view = view;
const store = createStore(chrome.storage.local);

let metas = []; // metadata only: content is loaded on select
let queued = null; // 'Add as snippet' selection ({ text, html, suggested }) waiting for the editor to be free
let listSeq = 0;
let selectedId = null;
let mode = "none"; // none | edit | new
let fullView = false; // view-mode choice: list hidden without editing (cleared when nothing or a new snippet is open)
let addMode = false;
let tags = [];
let baseline = { name: "", content: "", tags: [], type: "text" };
let loadedMeta = null; // { modified, created } of the snippet as the editor loaded it
let deletedExternally = false;
let editing = false; // existing snippets open read-only; "new" is always editing
let promptShown = false; // an in-pane prompt replaces the editor buttons
let selfWriting = false; // true while this page writes, so its own storage events are not "other device" changes
let debounce;

// ---------- attachments ----------
const dropboxFolder = () => createDropbox({ fetch: (...a) => fetch(...a), auth: createDropboxAuth({ fetch: (...a) => fetch(...a), area: chrome.storage.local, appKey: DROPBOX_APP_KEY }) });
async function attachmentsPanelState() {
  return { linked: !!(await createSyncState(chrome.storage.local).get()).linked, online: navigator.onLine };
}
const attachmentsApi = createAttachments({
  folder: dropboxFolder(), store, isOnline: () => navigator.onLine,
  isLinked: async () => !!(await createSyncState(chrome.storage.local).get()).linked,
});
// Full-window veil while a Dropbox delete runs: the rest of the page is inert, so no other action can start.
async function withBusy(text, fn) {
  const veil = $("busyVeil");
  const others = [...document.body.children].filter((n) => n !== veil && n.tagName !== "SCRIPT");
  $("busyText").textContent = text;
  veil.hidden = false;
  for (const n of others) n.inert = true;
  try { return await fn(); } finally {
    for (const n of others) n.inert = false;
    veil.hidden = true;
  }
}
const attachmentsPanel = mountAttachmentsPanel({
  host: $("attachPane"), api: attachmentsApi, t, showStatus, view, busy: (fn) => withBusy(t("attachmentDeleting"), fn),
  getState: attachmentsPanelState,
  getSnippet: (id) => store.get(id),
});

// ---------- status / confirm ----------
let statusTimer;
function showStatus(text, isError = false) {
  const el = $("status");
  el.textContent = text;
  el.classList.toggle("error", isError);
  el.hidden = false;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => (el.hidden = true), 4000);
}
function cancelConfirm() {
  promptShown = false;
  $("promptRow").hidden = true;
  applyEditorUi();
}
function askConfirm(text, noLabel, yesLabel, onYes, onNo) {
  $("confirmYes").classList.toggle("cancel", yesLabel === t("btnDiscard")); // Discard stays plain
  $("confirmText").textContent = text;
  $("confirmNo").textContent = noLabel;
  $("confirmYes").textContent = yesLabel;
  promptShown = true;
  applyEditorUi();
  $("promptRow").hidden = false;
  const done = () => cancelConfirm();
  $("confirmNo").onclick = () => { done(); onNo?.(); };
  $("confirmYes").onclick = () => { done(); onYes(); };
}

// ---------- list ----------
async function renderList() {
  const mine = ++listSeq;
  // Spinner in the search box only if the search is not instant; the text field stays editable and its value untouched.
  const spinTimer = setTimeout(() => { if (mine === listSeq) $("searchSpin").hidden = false; }, 150);
  let shown;
  try {
    shown = await store.search({ query: $("search").value, tag: $("tagFilter").value });
  } finally {
    clearTimeout(spinTimer);
    if (mine === listSeq) $("searchSpin").hidden = true;
  }
  if (mine !== listSeq) return;
  const ul = $("list");
  ul.replaceChildren();
  for (const m of shown) {
    const li = document.createElement("li");
    li.dataset.id = m.id;
    const txt = document.createElement("div");
    txt.className = "txt";
    const n = document.createElement("div");
    n.className = "n";
    n.textContent = m.name;
    txt.append(n);
    const tags = tagsText(m);
    if (tags) {
      const p = document.createElement("div");
      p.className = "tags";
      p.textContent = tags;
      txt.append(p);
    }
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "copybtn";
    copy.textContent = t("btnCopyRow");
    copy.title = rowCopyTip(m, t);
    li.append(txt, copy);
    ul.append(li);
  }
  markSelected();
}
function markSelected() {
  for (const li of $("list").children) li.classList.toggle("sel", mode === "edit" && li.dataset.id === selectedId);
}
function renderTagFilter() {
  const sel = $("tagFilter");
  const cur = sel.value;
  const list = allTags(metas);
  sel.replaceChildren(new Option(t("tagFilterAll"), ""), ...list.map((tag) => new Option(tag, tag)));
  sel.value = list.includes(cur) ? cur : "";
}
async function reload() {
  metas = await store.listMeta();
  renderTagFilter();
  await renderList();
  if (mode === "edit" && selectedId) attachmentsPanel.render(await store.get(selectedId));
}

// ---------- editor ----------
function renderChips() {
  for (const c of document.querySelectorAll(".chip")) c.remove();
  const input = $("tagInput");
  for (const tag of tags) {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.append(tag);
    const x = document.createElement("button");
    x.type = "button";
    x.textContent = "×";
    x.setAttribute("aria-label", t("removeTagLabel", [tag]));
    x.onclick = () => { tags = tags.filter((y) => y !== tag); renderChips(); };
    chip.append(x);
    input.before(chip);
  }
  updateSaveState();
}
function commitTagInput() {
  const input = $("tagInput");
  const parts = input.value.split(",");
  input.value = "";
  tags = normalizeTags([...tags, ...parts], allTags(metas));
  renderChips();
}
const getType = () => normalizeType($("typeSelect").value);
const setType = (v) => { $("typeSelect").value = normalizeType(v); };
// Content lives in the textarea (text, html) or the rich editor (rich). shownType = the type the surface currently shows.
let rich = null;
let shownType = "text";
const richEditor = () => (rich ??= createRichEditor($("richHost"), { onInput: () => updateSaveState(), onPaste: () => showNotice(t("noticeRichPasted")), t }));
// Markdown: the plain textarea plus a syntax toolbar above it (shown only while editing).
let mdBar = null;
const mdToolbar = () => (mdBar ??= createMdToolbar($("mdHost"), $("content"), { onInput: () => updateSaveState(), t }));
let htmlBar = null;
const htmlToolbar = () => (htmlBar ??= createHtmlToolbar($("htmlHost"), $("content"), { onInput: () => updateSaveState(), t }));
const getContent = () => (getType() === "rich" ? richEditor().getHtml() : $("content").value);
function showSurface() {
  shownType = getType();
  $("content").hidden = shownType === "rich";
  $("richHost").hidden = shownType !== "rich";
  if (shownType === "rich") richEditor();
  if (shownType === "md") mdToolbar();
  if (shownType === "html") htmlToolbar();
  syncToolbars();
}
// A syntax toolbar exists only for its own type (md, html) and only while editing.
function syncToolbars(readonly = $("content").readOnly) {
  for (const [type, host, bar] of [["md", "mdHost", mdBar], ["html", "htmlHost", htmlBar]]) {
    const show = shownType === type && !readonly;
    $(host).hidden = !show;
    bar?.setVisible(show); // hiding also closes an open link row and stops the bar reacting to keys
    bar?.setReadOnly(readonly);
  }
}
function setContent(v) {
  if (getType() === "rich") richEditor().setHtml(v);
  else $("content").value = v;
}
const focusContent = () => (getType() === "rich" ? richEditor().focus() : $("content").focus());
function readForm() {
  const pending = $("tagInput").value.split(",");
  return {
    name: $("name").value,
    content: getContent(),
    tags: normalizeTags([...tags, ...pending], allTags(metas)),
    type: getType(),
  };
}
function isDirty() {
  return formDirty(readForm(), baseline, mode);
}
function applyEditorUi() {
  const form = readForm(); // once: in Rich mode every read sanitizes the editor HTML
  const ui = editorUi({ mode, editing, dirty: formDirty(form, baseline, mode), deletedExternally, contentEmpty: !form.content, fullView });
  $("name").readOnly = ui.readonly;
  $("content").readOnly = ui.readonly;
  rich?.setReadOnly(ui.readonly);
  syncToolbars(ui.readonly);
  $("tagInput").readOnly = ui.readonly;
  // View mode: name and tag input take no focus or caret (the content stays selectable for copying).
  $("name").inert = ui.readonly;
  $("tagInput").inert = ui.readonly;
  $("typeSelect").disabled = ui.readonly;
  document.querySelector(".right").classList.toggle("tinted", ui.tint);
  document.querySelector(".right").classList.toggle("editing", !ui.readonly);
  document.body.classList.toggle("focus-edit", ui.focus);
  if (ui.readonly) maximizer?.restore(); // leaving edit mode by any route puts the window back
  showMaxButton();
  const kind = copyButtons(ui, promptShown, getType());
  $("copyBtn").hidden = kind === "none";
  $("copyRawBtn").hidden = kind !== "pair";
  const type = getType();
  if ($("copyBtn").dataset.orig === undefined) { // not mid-flash
    $("copyBtn").textContent = t("btnCopyContent");
    $("copyBtn").title = type === "text" ? t("copyContentTip") : t("copyFlavourTip");
  }
  if ($("copyRawBtn").dataset.orig === undefined) {
    $("copyRawBtn").textContent = t("btnCopyAsCode");
    $("copyRawBtn").title = t("copyFlavourTip");
  }
  $("editBtn").hidden = promptShown || ui.buttons !== "edit";
  $("cancelBtn").hidden = promptShown || ui.buttons !== "cancel-save";
  $("saveBtn").hidden = promptShown || ui.buttons !== "cancel-save";
  $("saveBtn").disabled = ui.saveDisabled;
}
const updateSaveState = applyEditorUi;
function showMaxButton() {
  const { visible, action } = maxButton({ mode, editing, canResize: !!maximizer });
  $("maxBtn").hidden = !visible;
  const label = action === "pane" ? (fullView ? t("btnBackToList") : t("btnFullWidth"))
    : maximizer?.active ? t("btnRestoreSize") : t("btnMaximize");
  $("maxBtn").setAttribute("aria-pressed", String(action === "pane" ? fullView : !!maximizer?.active)); // styled light blue while on
  $("maxBtn").title = label;
  $("maxBtn").setAttribute("aria-label", label);
}
$("maxBtn").addEventListener("click", async () => {
  const { action } = maxButton({ mode, editing, canResize: !!maximizer });
  if (action === "pane") fullView = !fullView;
  else if (action === "window") await maximizer.toggle();
  else return;
  applyEditorUi();
});
function startEditing({ focus = true } = {}) {
  editing = true;
  applyEditorUi();
  if (focus) focusContent();
}
// Back to view mode (Cancel / Discard of an existing snippet). Re-reads the snippet, so notices, the
// deleted-elsewhere flag and values changed on another device are all current again.
async function leaveEditing() {
  const s = await store.get(selectedId);
  if (s) { setEditor("edit", s); return; }
  await reload();
  setEditor("none", null);
}
// Cancel button and Esc: same rule. Clean (or a new snippet with no name, content or tags) leaves at once; dirty asks first.
function cancelEditing() {
  if (mode === "new") guardUnsaved(() => { dropQueued(); endAddMode(); setEditor("none", null); });
  else if (mode === "edit" && editing) guardUnsaved(leaveEditing);
}
function showNotice(text) {
  $("editorNotice").textContent = text;
  $("editorNotice").hidden = false;
}
function setEditor(m, snippet, { content = "", type = "text", editing: ed = m === "new" } = {}) {
  promptShown = false;
  $("promptRow").hidden = true;
  cancelFlash($("copyBtn")); // a running "Copied!" must not restore a label that belongs to the previous snippet
  cancelFlash($("copyRawBtn"));
  editing = ed;
  setDeleteArmed(false);
  $("tagsPanel").hidden = true;
  $("syncPanel").hidden = true;
  $("editorNotice").hidden = true;
  deletedExternally = false;
  loadedMeta = snippet ? { modified: snippet.modified, created: snippet.created } : null;
  mode = m;
  if (m === "none" || m === "new") fullView = false;
  selectedId = snippet?.id ?? null;
  const show = m !== "none";
  $("placeholder").hidden = show;
  $("editor").hidden = !show;
  $("name").value = snippet?.name ?? "";
  setType(snippet?.type ?? type);
  showSurface();
  setContent(snippet?.content ?? content);
  tags = [...(snippet?.tags ?? [])];
  $("tagInput").value = "";
  renderChips();
  for (const id of ["nameErr", "contentErr"]) $(id).hidden = true;
  baseline = { name: $("name").value, content: getContent(), tags: [...tags], type: getType() };
  if (m === "new" && content) baseline = { name: "", content: "", tags: [], type: "text" }; // prefilled content counts as unsaved
  $("deleteBtn").disabled = m !== "edit";
  updateSaveState();
  markSelected();
  attachmentsPanel.render(m === "edit" ? snippet : null, { unsaved: m === "new" });
}
function guardUnsaved(proceed) {
  if (!isDirty()) return proceed();
  askConfirm(t("unsavedChanges"), t("btnKeepEditing"), t("btnDiscard"), proceed);
}

// ---------- actions ----------
$("list").addEventListener("click", (e) => {
  const li = e.target.closest("li");
  if (!li) return;
  const copyBtn = e.target.closest(".copybtn");
  if (copyBtn) { // Copy button = copy (and close the toolbar popup); the rest of the row selects
    copyWithFeedback(store, li.dataset.id, copyBtn, { closeAfter: view === "toolbar" });
    return;
  }
  if (li.dataset.id === selectedId) return;
  guardUnsaved(async () => {
    dropQueued();
    const s = await store.get(li.dataset.id);
    if (!s) { await reload(); return; }
    endAddMode();
    setEditor("edit", s);
  });
});
$("newBtn").onclick = () => deleteArmed ? setDeleteArmed(false) : guardUnsaved(() => { dropQueued(); endAddMode(); setEditor("new", null); $("name").focus(); });
$("search").addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(() => renderList(), 200); });
$("tagFilter").addEventListener("change", () => renderList());
$("closeBtn").onclick = () => guardUnsaved(() => { queued = null; window.close(); });

// ---------- tag suggestions (custom dropdown: Tab / Down enter the list, Up/Down move, Enter adds, Esc closes) ----------
const suggestEl = $("tagSuggest");
let intoList = false;
const suggestItems = () => [...suggestEl.children];
function closeSuggest() {
  suggestEl.hidden = true;
  suggestEl.replaceChildren();
  $("tagInput").setAttribute("aria-expanded", "false");
}
function openSuggest() {
  const input = $("tagInput");
  const hits = suggestTags(allTags(metas), tags, input.value);
  if (!hits.length) { closeSuggest(); return; }
  suggestEl.replaceChildren(...hits.map((hit) => {
    const li = document.createElement("li");
    li.textContent = hit;
    li.tabIndex = -1;
    li.setAttribute("role", "option");
    return li;
  }));
  const r = input.getBoundingClientRect();
  suggestEl.style.left = `${r.left}px`;
  suggestEl.style.top = `${r.bottom + 2}px`;
  suggestEl.style.minWidth = `${Math.max(120, r.width)}px`;
  suggestEl.hidden = false;
  input.setAttribute("aria-expanded", "true");
}
function pickSuggestion(tag) {
  $("tagInput").value = "";
  tags = normalizeTags([...tags, tag], allTags(metas));
  closeSuggest();
  renderChips();
  $("tagInput").focus();
}
suggestEl.addEventListener("mousedown", (e) => e.preventDefault()); // keep focus in the input while clicking
suggestEl.addEventListener("click", (e) => { const li = e.target.closest("li"); if (li) pickSuggestion(li.textContent); });
suggestEl.addEventListener("keydown", (e) => {
  const items = suggestItems();
  const i = items.indexOf(document.activeElement);
  if (e.key === "ArrowDown") { e.preventDefault(); items[Math.min(i + 1, items.length - 1)]?.focus(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); if (i <= 0) $("tagInput").focus(); else items[i - 1].focus(); }
  else if (e.key === "Enter") { e.preventDefault(); if (i >= 0) pickSuggestion(items[i].textContent); }
  else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSuggest(); $("tagInput").focus(); }
  else if (e.key === "Tab") { e.preventDefault(); $("tagInput").focus(); } // Tab leaves the list back to the field
});
$("tagInput").addEventListener("input", openSuggest);
$("tagInput").addEventListener("focusout", () => setTimeout(() => {
  if (!suggestEl.contains(document.activeElement) && document.activeElement !== $("tagInput")) closeSuggest();
}, 0));

$("tagInput").addEventListener("keydown", (e) => {
  if ($("tagInput").readOnly) return; // view mode: Backspace must not remove tags
  const open = !suggestEl.hidden;
  if (open && (e.key === "Tab" && !e.shiftKey || e.key === "ArrowDown")) {
    e.preventDefault();
    intoList = true; // blur fires "change" on the field: it must not commit the half-typed text
    setTimeout(() => { intoList = false; }, 0);
    suggestItems()[0]?.focus();
  }
  else if (open && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSuggest(); }
  else if (e.key === "Enter" || e.key === ",") { e.preventDefault(); closeSuggest(); commitTagInput(); }
  else if (e.key === "Backspace" && !$("tagInput").value && tags.length) { tags.pop(); renderChips(); }
});
$("tagInput").addEventListener("change", () => { if (!intoList) commitTagInput(); });
$("editor").addEventListener("submit", (e) => e.preventDefault());

// Live name check for a NEW snippet (Save still reports the same error).
$("name").addEventListener("input", () => {
  if (mode !== "new") return;
  const n = $("name").value.trim().toLowerCase();
  const taken = n && metas.some((m) => m.name.toLowerCase() === n);
  $("nameErr").textContent = t(STORE_ERROR_KEYS.DUPLICATE_NAME);
  $("nameErr").hidden = !taken;
});

// Draft keeping: a NEW entry with a name and content is saved (by the service worker) when focus is lost (toolbar popup) or the page
// closes (both views). A taken name gets " (2)". Without name or content it is dropped. Edits of existing
// snippets are never auto-saved.
let autosaving = false;
async function autosaveDraft() {
  if (mode !== "new" || autosaving) return;
  const f = readForm();
  if (!f.name.trim() || !f.content.trim()) return;
  autosaving = true;
  selfWriting = true;
  try {
    // One message: the service worker does the write, so it completes even if this page is destroyed right now.
    const res = await chrome.runtime.sendMessage({ type: "draft-save", draft: f });
    if (!res?.ok) return;
    await reload();
    endAddMode();
    setEditor("edit", res.snippet);
    showStatus(t("savedAuto", [res.snippet.name]));
  } catch (err) {
    console.warn("Autosave failed:", err?.message ?? err);
  } finally {
    selfWriting = false;
    autosaving = false;
  }
}
if (view === "toolbar") window.addEventListener("blur", autosaveDraft);
window.addEventListener("pagehide", autosaveDraft);
async function showAutosaveNotice() {
  try {
    const { autosaved } = await chrome.storage.session.get("autosaved");
    if (!autosaved) return;
    await chrome.storage.session.remove("autosaved");
    showStatus(t("savedAuto", [autosaved]));
  } catch { /* no notice */ }
}
$("copyBtn").addEventListener("click", (e) => {
  e.preventDefault();
  const f = flavours(getType(), getContent());
  if (!f.plain) return;
  if (f.html === null) copyTextWithFeedback(f.plain, $("copyBtn"));
  else copyHtmlWithFeedback(f.html, $("copyBtn"), { plain: f.plain });
});
$("copyRawBtn").addEventListener("click", (e) => {
  e.preventDefault();
  const { code } = flavours(getType(), getContent());
  if (code) copyTextWithFeedback(code, $("copyRawBtn"));
});
for (const id of ["name", "content", "tagInput"]) $(id).addEventListener("input", updateSaveState);
// Type switch: the content is converted (text <-> rich, html -> rich, md -> html / rich) and the notice says what changed. Nothing is saved until Save.
$("typeSelect").addEventListener("change", () => {
  const prev = shownType;
  const next = getType();
  if (prev !== next) {
    const old = prev === "rich" ? richEditor().getHtml() : $("content").value;
    const { content, lossy } = convertContent(prev, next, old);
    showSurface();
    setContent(content);
    const msg = switchNotice(prev, next, old, lossy, t);
    if (msg) showNotice(msg);
  }
  updateSaveState();
});

// HTML snippets: Ctrl+V with HTML on the clipboard stores that HTML (as source text). Ctrl+Shift+V carries no text/html, so it stays plain.
// execCommand keeps the textarea's native undo; nothing is ever rendered or set through innerHTML.
$("content").addEventListener("paste", (e) => {
  if (getType() !== "html" || $("content").readOnly) return;
  const cap = capturePaste({ html: e.clipboardData?.getData("text/html") ?? "" });
  if (!cap) return;
  e.preventDefault();
  document.execCommand("insertText", false, cap.html);
  showNotice(t("noticeHtmlCaptured"));
  updateSaveState();
});

$("saveBtn").onclick = () => doSave(false);
$("editBtn").onclick = () => startEditing();
$("cancelBtn").onclick = () => cancelEditing();

// Re-creates a snippet that another device deleted (same id and created), after the usual checks.
async function recreate(f) {
  const name = f.name.trim();
  if (!name) throw new StoreError("NAME_REQUIRED");
  if (!f.content) throw new StoreError("CONTENT_REQUIRED");
  if (metas.some((m) => m.id !== selectedId && m.name.toLowerCase() === name.toLowerCase())) throw new StoreError("DUPLICATE_NAME");
  const t = Date.now();
  const snippet = { id: selectedId, name, content: f.content, tags: f.tags, type: f.type, created: loadedMeta?.created ?? t, modified: t };
  await store.upsertMany([snippet]);
  return snippet;
}

async function doSave(confirmedLarge) {
  for (const id of ["nameErr", "contentErr"]) $(id).hidden = true;
  selfWriting = true;
  try {
    const f = readForm();
    const warn = confirmedLarge ? null : largeWarning(f.content);
    if (warn) { askConfirm(t("largeWarning", [String(warn.kb)]), t("btnCancel"), t("btnSaveAnyway"), () => doSave(true)); return; }
    let saved;
    if (mode === "edit") {
      try {
        saved = await store.update(selectedId, f);
      } catch (err) {
        if (!(err instanceof StoreError && err.code === "NOT_FOUND")) throw err;
        saved = await recreate(f);
      }
    } else {
      saved = await store.add(f);
    }
    await reload();
    showStatus(t("saved"));
    if (queued !== null) { startAdd(); return; }
    endAddMode();
    setEditor("edit", saved);
  } catch (err) {
    if (!(err instanceof StoreError)) { showStatus(t("saveFailed", [String(err?.message ?? err)]), true); return; }
    const id = err.code === "CONTENT_REQUIRED" ? "contentErr" : "nameErr";
    $(id).textContent = STORE_ERROR_KEYS[err.code] ? t(STORE_ERROR_KEYS[err.code]) : err.code;
    $(id).hidden = false;
  } finally {
    selfWriting = false;
  }
}
// Delete is confirmed in place: New turns into Cancel and Delete into "Really?". Any other interaction disarms it.
let deleteArmed = false;
let deleteArmTimer;
function setDeleteArmed(on) {
  deleteArmed = on;
  clearTimeout(deleteArmTimer);
  if (on) deleteArmTimer = setTimeout(() => setDeleteArmed(false), 3000);
  $("newBtn").textContent = on ? t("btnCancel") : t("btnNew");
  $("newBtn").classList.toggle("cancel", on);
  $("deleteBtn").textContent = on ? t("btnReallyDelete") : t("btnDelete");
  $("deleteBtn").classList.toggle("armed", on);
}
async function performDelete(id, opts) {
  selfWriting = true;
  try {
    if (opts) await withBusy(t("attachmentDeleting"), () => attachmentsApi.deleteSnippet(id, opts)); else await store.remove(id);
    await reload();
  } catch (e) {
    showStatus(t(attachmentErrorKey(e instanceof AttachmentError ? e.code : undefined)), true); // snippet stays; non-attachment errors get the generic text
    return;
  } finally {
    selfWriting = false;
  }
  if (queued !== null) { startAdd(); return; }
  endAddMode();
  setEditor("none", null);
}
$("deleteBtn").onclick = async () => {
  if (!deleteArmed) { setDeleteArmed(true); return; }
  setDeleteArmed(false);
  const id = selectedId;
  const attachments = (await store.get(id))?.attachments ?? [];
  const plan = deletePlan(attachments, await attachmentsPanelState());
  if (plan === "plain") { await performDelete(id, null); return; }
  if (plan === "blocked-offline") { showStatus(t("attachmentDeleteOffline"), true); return; }
  if (plan === "prompt") askConfirm(t("attachmentDeleteAll", [String(attachments.length)]), t("btnCancel"), t("attachmentDeleteAllConfirm"), () => performDelete(id, {}));
  else askConfirm(t("attachmentDeleteKeep"), t("btnCancel"), t("btnDelete"), () => performDelete(id, { unlinkedOk: true }));
};
document.addEventListener("click", (e) => { if (deleteArmed && e.target !== $("deleteBtn") && e.target !== $("newBtn")) setDeleteArmed(false); }, true);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const act = escapeAction({ deleteArmed, promptShown, editing: editing || mode === "new", fullView });
  if (act !== "none") e.preventDefault(); // a handled Esc must not close the toolbar popup
  if (act === "disarm-delete") setDeleteArmed(false);
  else if (act === "leave-full-view") { fullView = false; applyEditorUi(); }
  else if (act === "cancel-edit") cancelEditing();
});
$("editor").addEventListener("input", () => setDeleteArmed(false));
// ---------- "Add as snippet" ----------
function endAddMode() {
  addMode = false;
  $("title").textContent = ""; // the icon alone is the header again
  $("title").hidden = true;
  $("closeBtn").textContent = t("btnClose");
}
function dropQueued() {
  if (queued !== null) showStatus(t("selectedDiscarded"), true);
  queued = null;
}
function startAdd() {
  const sel = queued;
  queued = null;
  // The user picks the type; Esc / Cancel leaves everything as it was.
  askAddType(sel, (type) => {
    addMode = true;
    $("title").textContent = t("titleAddSnippet"); // shown next to the icon while adding
    $("title").hidden = false;
    $("closeBtn").textContent = t("btnCancel");
    setEditor("new", null, { content: contentForType(type, sel), type });
    $("name").focus();
  });
}
// Type picker for "Add snippet": four type buttons, the suggested one highlighted and focused.
function askAddType(sel, onPick) {
  const modal = $("typeModal");
  const close = () => { modal.hidden = true; document.removeEventListener("keydown", onKey, true); };
  const onKey = (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation(); // the editor's own Esc handling must not run
    close();
  };
  for (const b of modal.querySelectorAll("[data-type]")) {
    const on = b.dataset.type === sel.suggested;
    b.classList.toggle("suggested", on);
    b.onclick = () => { close(); onPick(b.dataset.type); };
    if (on) setTimeout(() => b.focus());
  }
  $("typeModalCancel").onclick = close;
  document.addEventListener("keydown", onKey, true);
  modal.hidden = false;
}
async function applyPendingNew() {
  const { pendingNew } = await chrome.storage.session.get("pendingNew");
  if (!pendingNew) return;
  await chrome.storage.session.remove("pendingNew");
  queued = pendingNew;
  if (!isDirty()) { startAdd(); return; }
  askConfirm(t("unsavedAddSelected"), t("btnKeepEditing"), t("btnDiscard"), startAdd,
    () => showStatus(t("selectedKept")));
}
if (view === "window") {
  chrome.storage.session.onChanged.addListener((c) => {
    if (c.pendingNew?.newValue) applyPendingNew();
    if (c.openPanel?.newValue) applyOpenPanel();
    if (c.openAttachments?.newValue) applyOpenAttachments();
  });
}
// The toolbar gate asks the manager to open on the Sync panel (a hint in session storage, like pendingNew).
async function applyOpenPanel() {
  const { openPanel } = await chrome.storage.session.get("openPanel");
  if (!openPanel) return;
  await chrome.storage.session.remove("openPanel");
  if (openPanel === "sync" && syncPanel) guardUnsaved(showSyncPanel);
}
// The toolbar popup hands a snippet over (D21/D22): open it in the manager with its attachments pane showing.
async function applyOpenAttachments() {
  const { openAttachments } = await chrome.storage.session.get("openAttachments");
  if (openAttachments === undefined) return;
  await chrome.storage.session.remove("openAttachments");
  const id = parseOpenAttachments(openAttachments);
  if (!id) return;
  guardUnsaved(async () => {
    const s = await store.get(id);
    if (!s) return; // unknown id: ignored
    dropQueued();
    endAddMode();
    if (![...$("list").children].some((li) => li.dataset.id === id)) { // the filter hides it: reset search and tag
      $("search").value = "";
      $("tagFilter").value = "";
      await renderList();
    }
    setEditor("edit", s);
    attachmentsPanel.openPane();
  });
}
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local") return;
  await reload();
  if (!changes.meta || selfWriting || mode !== "edit" || !loadedMeta || deletedExternally) return;
  const current = metas.find((m) => m.id === selectedId);
  const kind = classifyExternalChange(loadedMeta, current, isDirty());
  if (kind === "refresh") {
    const s = await store.get(selectedId);
    if (s) setEditor("edit", s, { editing });
  } else if (kind === "notice-changed") {
    loadedMeta = { ...loadedMeta, modified: current.modified };
    showNotice(t("noticeChanged"));
  } else if (kind === "notice-deleted") {
    deletedExternally = true;
    showNotice(t("noticeDeleted"));
    startEditing({ focus: false }); // Save (re-create) must be reachable
  }
});
let tagsPanel = null;
function showTagsPanel() {
  dropQueued();
  endAddMode();
  setEditor("none", null);
  $("placeholder").hidden = true;
  $("tagsPanel").hidden = false;
  tagsPanel.render();
}
$("tagsBtn").onclick = () => guardUnsaved(showTagsPanel);
let syncPanel = null;
function showSyncPanel() {
  dropQueued();
  endAddMode();
  setEditor("none", null);
  $("placeholder").hidden = true;
  $("syncPanel").hidden = false;
  syncPanel.render();
}
$("syncBtn").onclick = () => guardUnsaved(showSyncPanel);
$("openMgrBtn").onclick = async () => {
  try { await chrome.runtime.sendMessage({ type: "open-manager" }); } catch { /* window opens anyway or not */ }
  window.close();
};

// ---------- toolbar popup: Sync now (only while Dropbox is linked) ----------
let syncNowClicked = false;
async function renderSyncNow() {
  const btn = $("syncNowBtn");
  const st = await createSyncState(chrome.storage.local).get();
  btn.hidden = !st.linked;
  if (!st.linked) return;
  const busy = syncBusy(st, syncNowClicked);
  const sv = syncButtonView(busy, t, signinPending(st));
  btn.textContent = sv.label;
  btn.disabled = sv.disabled;
  btn.setAttribute("aria-busy", String(busy));
}
function mountSyncNow() {
  $("syncNowBtn").onclick = async () => {
    if (syncNowClicked) return;
    syncNowClicked = true;
    renderSyncNow();
    try { await chrome.runtime.sendMessage({ type: "sync-now" }); } catch { /* state shows the outcome */ } finally { syncNowClicked = false; renderSyncNow(); }
  };
  chrome.storage.onChanged.addListener((changes, area) => { if (area === "local" && changes.sync) renderSyncNow(); });
  return renderSyncNow();
}

// ---------- toolbar popup: sync gate ----------
// When the badge "!" shows (Dropbox sign-in lost or a decision pending), the popup first shows what the
// user must do; the normal list appears as soon as sync is OK again.
async function mountSyncGate() {
  const gateEl = $("syncGate");
  const leave = () => { document.body.classList.remove("gating"); gateEl.hidden = true; };
  const gate = mountSyncPanel(gateEl, {
    compact: true, onResolved: leave,
    send: (msg) => chrome.runtime.sendMessage(msg),
    onStatus: (t, isErr) => showStatus(t, isErr),
  });
  if (!needsAttention(await createSyncState(chrome.storage.local).get())) return;
  document.body.classList.add("gating");
  gateEl.hidden = false;
  await gate.render();
}

// ---------- boot ----------
applyI18n(document, t); // static text from data-i18n attributes
await reload();
await showAutosaveNotice();
setEditor("none", null); // both views edit; the list holds metadata only, content loads per snippet
if (view === "toolbar") { await mountSyncGate(); await mountSyncNow(); }
if (view === "toolbar") $("search").focus(); // ready to type as soon as the popup opens
if (view === "window") {
  mountDataMenu($("dataMount"), store, { onStatus: (t, isErr) => showStatus(t, isErr) });
  tagsPanel = mountTagsPanel($("tagsPanel"), store, { onChanged: reload });
  syncPanel = mountSyncPanel($("syncPanel"), {
    send: (msg) => chrome.runtime.sendMessage(msg),
    onStatus: (t, isErr) => showStatus(t, isErr),
  });
  // Search gets the caret only when the manager opens without context; a hand-off (sync panel, attachments, selected text) has its own target.
  const handoff = await chrome.storage.session.get(["openPanel", "openAttachments", "pendingNew"]);
  const hasContext = Object.values(handoff).some((v) => v !== undefined && v !== null);
  await applyOpenPanel();
  await applyOpenAttachments();
  await applyPendingNew(); // only the window consumes "Add as snippet" text
  if (!hasContext) $("search").focus();
}
