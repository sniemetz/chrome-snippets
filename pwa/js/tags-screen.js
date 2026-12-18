// Tag manager screen: list of tags with counts, rename (merges into an existing tag that differs only by case) and delete.
// Tag text reaches the page only through textContent / value.
import { tagRows } from "./tags-model.js";

// onChanged(): called after every rename or delete, so the caller can refresh its list and sync. onClose(): Done.
export function mountTags(root, { store, onChanged, onClose, t, confirmFn = (m) => globalThis.confirm(m), doc = document }) {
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
  const listEl = el("ul", { class: "tag-list" });
  const errorEl = el("p", { class: "error", role: "alert" });
  let renaming = null; // the tag whose row shows the rename field
  let busy = false;

  async function change(fn) {
    if (busy) return;
    busy = true;
    errorEl.textContent = "";
    try {
      await fn();
      renaming = null;
      await onChanged?.();
    } catch (err) {
      errorEl.textContent = err?.code === "TAG_REQUIRED" ? t("errTagRequired") : t("errSaveFailed");
    } finally {
      busy = false;
      await render();
    }
  }

  async function render() {
    const rows = tagRows(await store.listMeta());
    if (!rows.length) { listEl.replaceChildren(el("li", { class: "note" }, t("tagsEmpty"))); return; }
    listEl.replaceChildren(...rows.map(({ tag, count }) => {
      if (renaming === tag) {
        const input = el("input", { type: "text", autocomplete: "off", "aria-label": t("tagRenameLabel") });
        input.value = tag;
        const apply = () => change(() => store.renameTag(tag, input.value));
        input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); apply(); } });
        queueMicrotask(() => input.focus());
        return el("li", { class: "tag-row" }, input,
          el("button", { type: "button", class: "primary", onclick: apply }, t("save")),
          el("button", { type: "button", onclick: () => { renaming = null; errorEl.textContent = ""; render(); } }, t("cancel")));
      }
      return el("li", { class: "tag-row" },
        el("span", { class: "tag-name" }, el("span", { class: "tag" }, tag), " ", el("span", { class: "note" }, t("tagCount", { n: count }))),
        el("button", { type: "button", onclick: () => { renaming = tag; errorEl.textContent = ""; render(); } }, t("rename")),
        el("button", { type: "button", class: "danger", onclick: () => { if (confirmFn(t("tagDeleteConfirm", { tag }))) change(() => store.deleteTag(tag)); } }, t("delete")));
    }));
  }

  root.replaceChildren(
    el("div", { class: "editor-head" }, el("strong", { class: "editor-title" }, t("tagsTitle")), el("button", { type: "button", class: "primary", onclick: () => onClose?.() }, t("done"))),
    errorEl,
    el("div", { class: "editor-body" }, listEl));
  render();
  return { unmount() { root.replaceChildren(); } };
}
