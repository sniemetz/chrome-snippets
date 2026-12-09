// Syntax toolbar for Markdown snippets: buttons that insert or wrap Markdown characters in the textarea. Nothing is rendered.
// Edits go through execCommand on the changed range, so the textarea's native undo (Ctrl+Z) reverts them.
import { applyMd, linkMd, imageMd, listEnter, listTab } from "./md-edit.js";

// opts: { onInput(), t(key), doc? } — doc is injectable for tests.
export function createMdToolbar(host, textarea, { onInput, t, doc = document }) {
  let readOnly = false;
  const el = (tag, props = {}, ...kids) => {
    const e = Object.assign(doc.createElement(tag), props);
    e.append(...kids);
    return e;
  };

  // Replace the textarea text with next.text, touching only the changed range, then select next.start..next.end.
  const commit = (next) => {
    const old = textarea.value;
    if (next.text !== old) {
      let a = 0;
      while (a < old.length && a < next.text.length && old[a] === next.text[a]) a++;
      let b = 0;
      while (b < old.length - a && b < next.text.length - a && old[old.length - 1 - b] === next.text[next.text.length - 1 - b]) b++;
      textarea.focus();
      textarea.setSelectionRange(a, old.length - b);
      const insert = next.text.slice(a, next.text.length - b);
      const ok = insert === "" ? doc.execCommand("delete") : doc.execCommand("insertText", false, insert);
      if (!ok || textarea.value !== next.text) textarea.value = next.text; // no execCommand: the edit still lands, without native undo
    }
    textarea.focus();
    textarea.setSelectionRange(next.start, next.end);
    onInput();
  };
  const current = () => ({ text: textarea.value, start: textarea.selectionStart ?? 0, end: textarea.selectionEnd ?? 0 });
  const act = (action) => { if (!readOnly) commit(applyMd(action, current())); };

  const controls = [];
  const btn = (label, title, fn) => {
    const b = el("button", { type: "button", className: "cancel rt-btn", textContent: label, title });
    b.setAttribute("aria-label", title);
    b.addEventListener("mousedown", (e) => e.preventDefault()); // keep the selection in the textarea
    b.addEventListener("click", () => { if (!readOnly) fn(); });
    controls.push(b);
    return b;
  };

  // One address row for link and image: [alt] [address] [Apply] [error].
  let rowKind = null;
  let saved = { start: 0, end: 0 };
  const row = el("div", { className: "rt-linkrow", hidden: true });
  const altInput = el("input", { type: "text", placeholder: t("mdAltLabel"), title: t("mdAltLabel") });
  altInput.setAttribute("aria-label", t("mdAltLabel"));
  const urlInput = el("input", { type: "text", placeholder: "https://", title: t("mdUrlLabel") });
  urlInput.setAttribute("aria-label", t("mdUrlLabel"));
  const err = el("span", { className: "err", hidden: true, textContent: t("mdUrlInvalid") });
  const apply = el("button", { type: "button", textContent: t("mdApply") });
  row.append(altInput, urlInput, apply, err);
  controls.push(altInput, urlInput, apply);

  const closeRow = () => { row.hidden = true; err.hidden = true; altInput.value = ""; urlInput.value = ""; rowKind = null; };
  const closeAndFocus = () => { closeRow(); textarea.focus(); textarea.setSelectionRange(saved.end, saved.end); };
  const openRow = (kind) => {
    const { text, start, end } = current();
    saved = { start, end };
    rowKind = kind;
    altInput.value = kind === "image" ? text.slice(start, end) : "";
    altInput.hidden = kind !== "image";
    urlInput.value = "";
    err.hidden = true;
    row.hidden = false;
    (kind === "image" && !altInput.value ? altInput : urlInput).focus();
  };
  const applyRow = () => {
    if (rowKind === null) return; // the row was closed (for example by an edit): nothing to apply
    const url = urlInput.value.trim();
    if (!url || /\s/.test(url)) { err.hidden = false; return; }
    const sel = { text: textarea.value, start: saved.start, end: saved.end };
    const next = rowKind === "image" ? imageMd(sel, altInput.value.trim(), url) : linkMd(sel, url);
    closeRow();
    textarea.focus();
    textarea.setSelectionRange(saved.start, saved.end);
    commit(next);
  };
  apply.addEventListener("click", applyRow);
  // Any edit while the row is open moves the offsets it saved, so the row closes instead of writing at a stale spot.
  textarea.addEventListener("input", () => { if (rowKind !== null) closeRow(); });
  for (const input of [altInput, urlInput]) {
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); applyRow(); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeAndFocus(); }
    });
  }

  const heading = el("select", { className: "rt-select", title: t("mdHeading") });
  heading.setAttribute("aria-label", t("mdHeading"));
  heading.append(...[["", t("mdHeading")], ["h1", t("mdH1")], ["h2", t("mdH2")], ["h3", t("mdH3")]].map(([value, textContent]) => el("option", { value, textContent })));
  heading.addEventListener("change", () => { const v = heading.value; heading.selectedIndex = 0; if (v) act(v); });
  controls.push(heading);

  const bar = el("div", { className: "rt-bar" });
  bar.append(
    btn("B", t("mdBold"), () => act("bold")),
    btn("I", t("mdItalic"), () => act("italic")),
    btn("S", t("mdStrike"), () => act("strike")),
    heading,
    btn("•", t("mdBullet"), () => act("ul")),
    btn("1.", t("mdNumbered"), () => act("ol")),
    btn("☑", t("mdTask"), () => act("task")),
    btn("❝", t("mdQuote"), () => act("quote")),
    btn("</>", t("mdCode"), () => act("code")),
    btn("{ }", t("mdCodeBlock"), () => act("codeblock")),
    btn("\u{1F517}", t("mdLink"), () => openRow("link")),
    btn("\u{1F5BC}", t("mdImage"), () => openRow("image")),
    btn("―", t("mdRule"), () => act("rule")),
    btn("▦", t("mdTable"), () => act("table")),
  );
  host.replaceChildren(bar, row);

  textarea.addEventListener("keydown", (e) => {
    if (readOnly || e.isComposing) return;
    const key = String(e.key).toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      if (key === "b" || key === "i") { e.preventDefault(); act(key === "b" ? "bold" : "italic"); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Lists: Enter continues the item, Tab / Shift+Tab nest it. Anywhere else the keys do their normal thing.
    let next = null;
    if (key === "enter" && !e.shiftKey) next = listEnter(current());
    else if (key === "tab") next = listTab(current(), e.shiftKey);
    if (next) { e.preventDefault(); commit(next); }
  });

  return {
    setReadOnly(on) {
      readOnly = !!on;
      for (const c of controls) c.disabled = readOnly;
      if (readOnly) closeRow();
    },
    setVisible(on) { host.hidden = !on; if (!on) closeRow(); },
  };
}
