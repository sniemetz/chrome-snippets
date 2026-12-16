// WYSIWYG editor for "rich" snippets: a contenteditable surface plus a small toolbar, built with execCommand in our own page.
// The surface is never trusted: everything read from it or written to it passes through sanitizeRich.
import { sanitizeRich, SIZE_PRESETS } from "./sanitize.js";
import { toPlain } from "./plain.js";
import { richInsert } from "./html-capture.js";
import { escapeHtml } from "./entities.js";

const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

// opts: { onInput(), onPaste?(), t(key) }
export function createRichEditor(host, { onInput, onPaste, t }) {
  const exec = (cmd, value) => document.execCommand(cmd, false, value ?? null);
  const surface = el("div", { className: "rt-surface", contentEditable: "true", spellcheck: true });
  surface.setAttribute("role", "textbox");
  surface.setAttribute("aria-multiline", "true");

  // Keep the last selection inside the surface: toolbar selects and the link field take focus away from it.
  let lastRange = null;
  const onSel = () => {
    const sel = document.getSelection();
    if (sel && sel.rangeCount && surface.contains(sel.anchorNode)) lastRange = sel.getRangeAt(0).cloneRange();
  };
  document.addEventListener("selectionchange", onSel);
  const restore = () => {
    surface.focus();
    if (!lastRange) return;
    const sel = document.getSelection();
    sel.removeAllRanges();
    sel.addRange(lastRange);
  };
  const run = (fn) => () => { restore(); exec("styleWithCSS", false); fn(); onInput(); };

  const btn = (label, title, fn) => {
    const b = el("button", { type: "button", className: "cancel rt-btn", textContent: label, title });
    b.setAttribute("aria-label", title);
    b.addEventListener("mousedown", (e) => e.preventDefault()); // keep the selection in the surface
    b.addEventListener("click", run(fn));
    return b;
  };
  const select = (title, options, fn) => {
    const s = el("select", { className: "rt-select", title });
    s.setAttribute("aria-label", title);
    s.append(...options.map(([value, textContent]) => el("option", { value, textContent })));
    s.addEventListener("change", () => { const v = s.value; run(() => fn(v))(); s.selectedIndex = 0; });
    return s;
  };

  // Size: execCommand("fontSize") makes <font size=7> elements; swap them for a span with an allowed px size.
  const applySize = (px) => {
    exec("fontSize", "7");
    for (const f of surface.querySelectorAll("font[size='7']")) {
      const s = el("span");
      s.style.fontSize = px + "px";
      s.append(...f.childNodes);
      f.replaceWith(s);
    }
  };

  // Indent and outdent only act inside a list item (Chrome would otherwise wrap text in a blockquote, which the allowlist drops).
  const inListItem = () => {
    const sel = document.getSelection();
    let n = sel && sel.rangeCount ? sel.anchorNode : null;
    for (; n && n !== surface; n = n.parentNode) if (n.nodeName === "LI") return true;
    return false;
  };
  const indent = (out) => { if (inListItem()) exec(out ? "outdent" : "indent"); };
  // Tab / Shift+Tab inside a list item; elsewhere Tab keeps moving focus.
  surface.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey || !inListItem()) return;
    e.preventDefault();
    indent(e.shiftKey);
    onInput();
  });

  const bar = el("div", { className: "rt-bar" });
  const linkRow = el("div", { className: "rt-linkrow", hidden: true });
  const linkInput = el("input", { type: "text", placeholder: "https://", title: t("rtLinkPrompt") });
  linkInput.setAttribute("aria-label", t("rtLinkPrompt"));
  const linkErr = el("span", { className: "err", hidden: true, textContent: t("rtLinkInvalid") });
  // One link button: inside a link the row edits or removes it, otherwise it inserts a new one.
  let editingLink = null;
  const linkAround = (n) => { for (; n && n !== surface; n = n.parentNode) if (n.nodeName === "A") return n; return null; };
  const linkAt = () => { // only when the cursor or the whole selection lies inside one link
    const a = linkAround(lastRange?.startContainer);
    return a && a === linkAround(lastRange?.endContainer) ? a : null;
  };
  const selectLink = (link) => { // whole link text, so the browser command (and its undo) applies to all of it
    const range = document.createRange();
    range.selectNodeContents(link);
    lastRange = range;
    restore();
  };
  const hideRow = () => { linkRow.hidden = true; linkErr.hidden = true; linkInput.value = ""; };
  const closeLink = () => { hideRow(); restore(); };
  const applyLink = () => {
    const url = linkInput.value.trim();
    if (!/^(https?:\/\/|mailto:)\S+$/i.test(url)) { linkErr.hidden = false; return; }
    hideRow();
    if (editingLink?.isConnected) { selectLink(editingLink); exec("createLink", url); }
    else {
      restore();
      if (lastRange && lastRange.collapsed) exec("insertHTML", `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`);
      else exec("createLink", url);
    }
    onInput();
  };
  const removeLink = () => {
    hideRow();
    if (editingLink?.isConnected) { selectLink(editingLink); exec("unlink"); }
    onInput();
  };
  linkInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); applyLink(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeLink(); }
  });
  // Going back into the text closes the row: it would otherwise still act on the previously chosen link.
  surface.addEventListener("mousedown", () => { if (!linkRow.hidden) { hideRow(); editingLink = null; } });
  surface.addEventListener("keydown", () => { if (!linkRow.hidden) { hideRow(); editingLink = null; } });
  const linkApply = el("button", { type: "button", textContent: t("rtLinkApply") });
  linkApply.addEventListener("click", applyLink);
  const linkRemove = el("button", { type: "button", className: "cancel", textContent: t("rtUnlink"), hidden: true });
  linkRemove.addEventListener("click", removeLink);
  linkRow.append(linkInput, linkApply, linkRemove, linkErr);

  const linkBtn = btn("\u{1F517}", t("rtLink"), () => {});
  linkBtn.addEventListener("click", () => { // run() already restored and kept the range
    editingLink = linkAt();
    linkInput.value = editingLink?.getAttribute("href") ?? "";
    linkRemove.hidden = !editingLink;
    linkErr.hidden = true;
    linkRow.hidden = false;
    linkInput.focus();
  });
  bar.append(
    btn("B", t("rtBold"), () => exec("bold")),
    btn("I", t("rtItalic"), () => exec("italic")),
    btn("U", t("rtUnderline"), () => exec("underline")),
    select(t("rtFormat"), [["", t("rtFormat")], ["p", t("rtParagraph")], ["h1", t("rtH1")], ["h2", t("rtH2")], ["h3", t("rtH3")]], (v) => v && exec("formatBlock", `<${v}>`)),
    select(t("rtSize"), [["", t("rtSize")], ["small", t("rtSizeSmall")], ["normal", t("rtSizeNormal")], ["large", t("rtSizeLarge")], ["larger", t("rtSizeLarger")], ["huge", t("rtSizeHuge")]], (v) => v && applySize(SIZE_PRESETS[v])),
    btn("•", t("rtBulletList"), () => exec("insertUnorderedList")),
    btn("1.", t("rtNumberList"), () => exec("insertOrderedList")),
    btn("\u21E5", t("rtIndent"), () => indent(false)),
    btn("\u21E4", t("rtOutdent"), () => indent(true)),
    linkBtn,
    btn("―", t("rtRule"), () => exec("insertHorizontalRule")),
    btn("Tx", t("rtClear"), () => { exec("removeFormat"); exec("formatBlock", "<p>"); }),
  );

  // Paste and drop: a text/html flavour is never left to the browser; only its sanitized form (or its plain text) is inserted.
  // Plain-only pastes (Ctrl+Shift+V) stay native.
  const insertFrom = (dt) => {
    const ins = richInsert({ html: dt?.getData("text/html") ?? "", text: dt?.getData("text/plain") ?? "" });
    if (!ins) return false;
    if (ins.html) exec("insertHTML", ins.html);
    else if (ins.text) exec("insertText", ins.text);
    onPaste?.();
    onInput();
    return true;
  };
  surface.addEventListener("paste", (e) => {
    if (insertFrom(e.clipboardData) || e.clipboardData?.files?.length) e.preventDefault(); // pasted images/files are ignored, never shown
  });
  let internalDrag = false; // a drag that started inside the surface is a move: leave it to the browser
  surface.addEventListener("dragstart", () => { internalDrag = true; });
  surface.addEventListener("dragend", () => { internalDrag = false; });
  surface.addEventListener("drop", (e) => {
    if (internalDrag) { internalDrag = false; return; }
    const range = document.caretRangeFromPoint?.(e.clientX, e.clientY);
    if (range) { const sel = document.getSelection(); sel.removeAllRanges(); sel.addRange(range); }
    e.preventDefault(); // always handled here: files and links must not navigate the page, plain text is inserted as text
    if (insertFrom(e.dataTransfer)) return;
    const text = e.dataTransfer?.getData("text/plain") ?? "";
    if (text) { exec("insertText", text); onInput(); }
  });
  surface.addEventListener("input", onInput);
  surface.addEventListener("focus", () => exec("defaultParagraphSeparator", "p"), { once: true });

  host.replaceChildren(bar, linkRow, surface);

  return {
    // "" when the surface holds no text (an emptied surface keeps a stray <br>).
    getHtml() {
      const h = sanitizeRich(surface.innerHTML);
      return toPlain(h).trim() ? h : "";
    },
    setHtml(html) {
      surface.innerHTML = sanitizeRich(html);
      lastRange = null;
    },
    setReadOnly(on) {
      surface.contentEditable = on ? "false" : "true";
      bar.hidden = on;
      if (on) linkRow.hidden = true;
    },
    focus() { surface.focus(); },
    destroy() { document.removeEventListener("selectionchange", onSel); host.replaceChildren(); },
  };
}
