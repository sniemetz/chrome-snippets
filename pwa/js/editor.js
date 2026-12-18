// Editor screen (DOM) around the editor model. Snippet text reaches the page only through value / textContent.
import { createMdToolbar } from "../lib/md-toolbar.js";
import { createHtmlToolbar } from "../lib/html-toolbar.js";
import { createRichEditor } from "../lib/rich-editor.js"; // the only importer: it writes sanitized HTML into a contenteditable surface
import { suggestTags } from "../lib/tags.js";
import { addTags, removeTag } from "./tags-input.js";
import { deletePlan } from "../lib/attachments-model.js";
import { attachmentText } from "./attachments-view.js";

const ARM_MS = 3000;

// editor: createEditor(...) result; tags: every tag in the library (for suggestions and spelling).
// Callbacks: onSaved(snippet), onDeleted(), onClose() (cancelled), onReload() (user asked for the other version).
// Returns { requestCancel(): "closed" | "needs-confirm", externalChange(meta | undefined), unmount() }.
// attach (optional): { api: createAttachments(...), state(): { linked, online }, busy?(fn) }; with it, deleting a snippet that has attachments follows deletePlan.
export function mountEditor(root, { editor, tags, onSaved, onDeleted, onClose, onReload, t, attach = null, doc = document }) {
  const el = (tag, attrs = {}, ...kids) => {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    n.append(...kids);
    return n;
  };
  const TYPE_LABEL = { text: t("typeText"), html: t("typeHtml"), md: t("typeMd"), rich: t("typeRich") };
  // The shared toolbars ask for their labels by key; the literal t() calls keep the string guard able to see every key.
  const TB = {
    mdBold: t("mdBold"), mdItalic: t("mdItalic"), mdStrike: t("mdStrike"), mdHeading: t("mdHeading"), mdH1: t("mdH1"), mdH2: t("mdH2"), mdH3: t("mdH3"),
    mdBullet: t("mdBullet"), mdNumbered: t("mdNumbered"), mdTask: t("mdTask"), mdQuote: t("mdQuote"), mdCode: t("mdCode"), mdCodeBlock: t("mdCodeBlock"),
    mdLink: t("mdLink"), mdImage: t("mdImage"), mdRule: t("mdRule"), mdTable: t("mdTable"), mdAltLabel: t("mdAltLabel"), mdUrlLabel: t("mdUrlLabel"),
    mdApply: t("mdApply"), mdUrlInvalid: t("mdUrlInvalid"), htmlUnderline: t("htmlUnderline"), htmlLineBreak: t("htmlLineBreak"), htmlParagraph: t("htmlParagraph"),
  };
  const RT = {
    rtBold: t("rtBold"), rtBulletList: t("rtBulletList"), rtClear: t("rtClear"), rtFormat: t("rtFormat"), rtH1: t("rtH1"), rtH2: t("rtH2"), rtH3: t("rtH3"), rtIndent: t("rtIndent"), rtItalic: t("rtItalic"), rtLink: t("rtLink"), rtLinkApply: t("rtLinkApply"), rtLinkInvalid: t("rtLinkInvalid"), rtLinkPrompt: t("rtLinkPrompt"), rtNumberList: t("rtNumberList"), rtOutdent: t("rtOutdent"), rtParagraph: t("rtParagraph"), rtRule: t("rtRule"), rtSize: t("rtSize"), rtSizeHuge: t("rtSizeHuge"), rtSizeLarge: t("rtSizeLarge"), rtSizeLarger: t("rtSizeLarger"), rtSizeNormal: t("rtSizeNormal"), rtSizeSmall: t("rtSizeSmall"), rtUnderline: t("rtUnderline"), rtUnlink: t("rtUnlink"),
  };
  const tb = (k) => TB[k];
  const rtb = (k) => RT[k];
  const ERRORS = { NAME_REQUIRED: t("errNameRequired"), CONTENT_REQUIRED: t("errContentRequired"), DUPLICATE_NAME: t("errDuplicateName"), NOT_FOUND: t("errNotFound") };

  if (editor.mode === "view") editor.startEdit();
  const existing = editor.mode === "edit";

  // ---- parts
  const cancelBtn = el("button", { type: "button", onclick: () => cancel() }, t("cancel"));
  const saveBtn = el("button", { type: "button", class: "primary", onclick: () => save() }, t("save"));
  const nameInput = el("input", { type: "text", id: "edName", autocomplete: "off", "aria-label": t("labelName"), placeholder: t("labelName") });
  const typeSel = el("select", { "aria-label": t("labelType") }, ...editor.types.map((v) => el("option", { value: v }, TYPE_LABEL[v])));
  const area = el("textarea", { id: "edContent", rows: "12", spellcheck: "false", "aria-label": t("labelContent") });
  const mdHost = el("div", { class: "toolbar-host", hidden: "" });
  const htmlHost = el("div", { class: "toolbar-host", hidden: "" });
  const richHost = el("div", { class: "rt-host", hidden: "" });
  // Android: a tap on a toolbar button must not take focus (and the keyboard) from the text field. The shared toolbar
  // prevents mousedown; pointerdown is added here so touch input behaves the same.
  for (const h of [mdHost, htmlHost, richHost]) h.addEventListener("pointerdown", (e) => { if (e.target.closest("button")) e.preventDefault(); });
  const errorEl = el("p", { class: "error", role: "alert" });
  const noticeEl = el("p", { class: "note edit-notice", role: "status", hidden: "" });
  const reloadBtn = el("button", { type: "button", hidden: "", onclick: () => onReload?.() }, t("reload"));
  const chipsEl = el("div", { class: "chips" });
  const tagInput = el("input", { type: "text", autocomplete: "off", autocapitalize: "off", "aria-label": t("labelTags"), placeholder: t("tagPlaceholder") });
  const suggestEl = el("div", { class: "suggest", hidden: "" });
  const discardBar = el("div", { class: "banner", hidden: "" },
    el("span", {}, t("discardPrompt")), " ",
    el("button", { type: "button", onclick: () => close() }, t("discard")), " ",
    el("button", { type: "button", onclick: () => { discardBar.hidden = true; } }, t("keepEditing")));
  const deleteBtn = el("button", { type: "button", class: "danger", onclick: () => armOrDelete() }, t("delete"));
  // Second step for a snippet with attachments: says what happens to the files and asks again.
  const delText = el("span", {});
  const delConfirmBtn = el("button", { type: "button", class: "danger" }, "");
  const delBar = el("div", { class: "banner", hidden: "" }, delText, " ", delConfirmBtn, " ",
    el("button", { type: "button", onclick: () => { delBar.hidden = true; deleteBtn.disabled = false; disarm(); } }, t("cancel")));

  const mdBar = createMdToolbar(mdHost, area, { onInput: () => onInput(), t: tb, doc });
  const htmlBar = createHtmlToolbar(htmlHost, area, { onInput: () => onInput(), t: tb, doc });
  const rich = createRichEditor(richHost, { onInput: () => richInput(), t: rtb });
  // Rich content: the stored string stays in the form until the surface is touched (it fired input, or content was converted
  // into it), so opening and saving a rename never rewrites it. Once touched, the surface's sanitized HTML is the content.
  let richTouched = false;
  const readContent = () => (editor.form.type !== "rich" ? area.value : richTouched ? rich.getHtml() : editor.form.content);

  root.replaceChildren(
    el("div", { class: "editor-head" }, cancelBtn, el("span", { class: "editor-title" }), saveBtn),
    discardBar, delBar, errorEl, noticeEl, reloadBtn,
    el("div", { class: "editor-body" },
      nameInput, typeSel, mdHost, htmlHost, richHost, area,
      el("label", { class: "note" }, t("labelTags")), chipsEl, tagInput, suggestEl,
      ...(existing ? [deleteBtn] : [])));

  // ---- render
  function syncType() {
    typeSel.value = editor.form.type;
    mdHost.hidden = editor.form.type !== "md";
    htmlHost.hidden = editor.form.type !== "html";
    richHost.hidden = editor.form.type !== "rich";
    area.hidden = editor.form.type === "rich";
    mdBar.setVisible(editor.form.type === "md");
    htmlBar.setVisible(editor.form.type === "html");
  }
  function renderChips() {
    chipsEl.replaceChildren(...editor.form.tags.map((g) => el("span", { class: "tag chip" }, g,
      el("button", { type: "button", class: "chip-x", "aria-label": t("removeTag", { tag: g }), onclick: () => { editor.setTags(removeTag(editor.form.tags, g)); renderChips(); updateSave(); } }, "×"))));
  }
  function renderSuggest() {
    const hits = suggestTags(tags, editor.form.tags, tagInput.value).slice(0, 6);
    suggestEl.hidden = !hits.length;
    suggestEl.replaceChildren(...hits.map((g) => el("button", { type: "button", class: "suggest-item", onclick: () => addTag(g) }, g)));
  }
  function updateSave() { saveBtn.disabled = editor.saveDisabled() || saving; }
  function addTag(text) {
    editor.setTags(addTags(editor.form.tags, text, tags));
    tagInput.value = "";
    renderChips();
    renderSuggest();
    updateSave();
  }
  function richInput() {
    richTouched = true;
    editor.setContent(rich.getHtml());
    errorEl.textContent = "";
    updateSave();
  }
  function onInput() {
    editor.setContent(area.value);
    errorEl.textContent = "";
    updateSave();
  }

  // ---- actions
  let saving = false;
  async function save() {
    if (saving) return;
    if (tagInput.value.trim()) addTag(tagInput.value); // a tag typed but not confirmed is not lost
    editor.setName(nameInput.value);
    editor.setContent(readContent());
    saving = true;
    saveBtn.disabled = true;
    saveBtn.textContent = t("saving");
    try {
      const r = await editor.save();
      if (r.ok) { onSaved?.(r.snippet); return; }
      errorEl.textContent = ERRORS[r.code];
      if (r.code === "NAME_REQUIRED" || r.code === "DUPLICATE_NAME") nameInput.focus();
    } catch {
      errorEl.textContent = t("errSaveFailed");
    } finally {
      saving = false;
      saveBtn.textContent = t("save");
      updateSave();
    }
  }
  function cancel() {
    editor.setName(nameInput.value);
    editor.setContent(readContent());
    if (editor.cancel() === "needs-confirm") { discardBar.hidden = false; return "needs-confirm"; }
    close();
    return "closed";
  }
  const close = () => onClose?.();
  let armTimer;
  async function armOrDelete() {
    if (!deleteBtn.classList.contains("armed")) {
      deleteBtn.classList.add("armed");
      deleteBtn.textContent = t("reallyDelete");
      armTimer = setTimeout(disarm, ARM_MS);
      return;
    }
    clearTimeout(armTimer);
    deleteBtn.disabled = true;
    try {
      const atts = attach ? await editor.attachments() : [];
      const plan = deletePlan(atts, attach ? attach.state() : { linked: true, online: true });
      if (plan === "plain") { await editor.remove(); onDeleted?.(); return; }
      if (plan === "blocked-offline") { errorEl.textContent = t("attachmentDeleteOffline"); deleteBtn.disabled = false; disarm(); return; }
      // The user confirms once more, with the consequences for the files spelled out.
      const unlinked = plan === "warn-unlinked";
      delText.textContent = unlinked ? t("attachmentDeleteKeep") : t("attachmentDeleteAll", { n: atts.length });
      delConfirmBtn.textContent = unlinked ? t("delete") : t("attachmentDeleteAllConfirm");
      delConfirmBtn.onclick = () => finishDelete(unlinked);
      delBar.hidden = false;
    } catch { deleteBtn.disabled = false; disarm(); errorEl.textContent = t("errSaveFailed"); }
  }
  async function finishDelete(unlinkedOk) {
    delConfirmBtn.disabled = true;
    try {
      const busy = attach.busy ?? ((fn) => fn());
      await busy(() => editor.remove((id) => attach.api.deleteSnippet(id, unlinkedOk ? { unlinkedOk: true } : {})));
      onDeleted?.();
    } catch (err) {
      delConfirmBtn.disabled = false;
      delBar.hidden = true;
      deleteBtn.disabled = false;
      disarm();
      errorEl.textContent = err?.name === "AttachmentError" ? attachmentText(t, err.code, err) : t("errSaveFailed");
    }
  }
  function disarm() { deleteBtn.classList.remove("armed"); deleteBtn.textContent = t("delete"); }

  nameInput.addEventListener("input", () => { editor.setName(nameInput.value); errorEl.textContent = ""; updateSave(); });
  area.addEventListener("input", onInput);
  typeSel.addEventListener("change", () => {
    editor.setName(nameInput.value);
    editor.setContent(readContent());
    const { notice } = editor.setType(typeSel.value);
    fillContent(true);
    syncType();
    noticeEl.hidden = !notice;
    noticeEl.textContent = notice ?? "";
    updateSave();
  });
  tagInput.addEventListener("input", () => {
    if (tagInput.value.includes(",")) addTag(tagInput.value);
    else renderSuggest();
  });
  tagInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); if (tagInput.value.trim()) addTag(tagInput.value); }
    else if (e.key === "Backspace" && !tagInput.value && editor.form.tags.length) { editor.setTags(editor.form.tags.slice(0, -1)); renderChips(); updateSave(); }
  });

  // Put the form's content into whichever field the current type uses.
  function fillContent(converted) {
    if (editor.form.type === "rich") { rich.setHtml(editor.form.content); richTouched = converted; }
    else area.value = editor.form.content;
  }

  nameInput.value = editor.form.name;
  fillContent(false);
  syncType();
  renderChips();
  updateSave();
  if (!existing) nameInput.focus();

  return {
    requestCancel: cancel,
    // After a sync: meta = the open snippet's current meta (undefined = gone). "refresh" is for the caller (onReload).
    externalChange(meta) {
      const r = editor.externalChange(meta);
      if (r === "refresh") onReload?.();
      const msg = r === "notice-deleted" ? t("noticeDeleted") : r === "notice-changed" ? t("noticeChanged") : "";
      noticeEl.hidden = !msg;
      noticeEl.textContent = msg;
      reloadBtn.hidden = r !== "notice-changed";
      updateSave();
      return r;
    },
    unmount() { clearTimeout(armTimer); rich.destroy(); root.replaceChildren(); },
  };
}
