// Shared syntax toolbar (Markdown and HTML code): buttons that insert or wrap syntax in the textarea. Nothing is rendered.
// Edits go through execCommand on the changed range, so the textarea's native undo (Ctrl+Z) reverts them.
// spec: { buttons: [{ label, title, action } | { select: true, title, options: [[value, label]] } | { label, title, row: "link" | "image" }],
//         apply(action, sel), link(sel, url), image(sel, alt, url), enter?(sel), shiftEnter?(sel), tab?(sel, outdent),
//         strings: { alt, url, apply, invalid } }   (sel and results are { text, start, end })
// opts: { onInput(), doc? } — doc is injectable for tests.
export function createSyntaxToolbar(host, textarea, spec, { onInput, doc = document }) {
  let readOnly = false;
  let visible = true; // a hidden toolbar must not react to keys: two toolbars can share one textarea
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
  const act = (action) => { if (!readOnly) commit(spec.apply(action, current())); };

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
  const altInput = el("input", { type: "text", placeholder: spec.strings.alt, title: spec.strings.alt });
  altInput.setAttribute("aria-label", spec.strings.alt);
  const urlInput = el("input", { type: "text", placeholder: "https://", title: spec.strings.url });
  urlInput.setAttribute("aria-label", spec.strings.url);
  const err = el("span", { className: "err", hidden: true, textContent: spec.strings.invalid });
  const apply = el("button", { type: "button", textContent: spec.strings.apply });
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
    const next = rowKind === "image" ? spec.image(sel, altInput.value.trim(), url) : spec.link(sel, url);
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

  const bar = el("div", { className: "rt-bar" });
  for (const b of spec.buttons) {
    if (b.select) {
      const sel = el("select", { className: "rt-select", title: b.title });
      sel.setAttribute("aria-label", b.title);
      sel.append(...b.options.map(([value, textContent]) => el("option", { value, textContent })));
      sel.addEventListener("change", () => { const v = sel.value; sel.selectedIndex = 0; if (v) act(v); });
      controls.push(sel);
      bar.append(sel);
    } else {
      bar.append(btn(b.label, b.title, b.row ? () => openRow(b.row) : () => act(b.action)));
    }
  }
  host.replaceChildren(bar, row);

  textarea.addEventListener("keydown", (e) => {
    if (readOnly || !visible || e.isComposing) return;
    const key = String(e.key).toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      if (key === "b" || key === "i") { e.preventDefault(); act(key === "b" ? "bold" : "italic"); }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Enter / Tab keys of the syntax (lists): the spec decides; anywhere else the keys do their normal thing.
    let next = null;
    if (key === "enter") next = (e.shiftKey ? spec.shiftEnter : spec.enter)?.(current()) ?? null;
    else if (key === "tab") next = spec.tab?.(current(), e.shiftKey) ?? null;
    if (next) { e.preventDefault(); commit(next); }
  });

  return {
    setReadOnly(on) {
      readOnly = !!on;
      for (const c of controls) c.disabled = readOnly;
      if (readOnly) closeRow();
    },
    setVisible(on) { visible = !!on; host.hidden = !on; if (!on) closeRow(); },
  };
}
