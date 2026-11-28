import { StoreError } from "../lib/store.js";
import { tagCounts } from "../lib/tags.js";
import { STORE_ERROR_KEYS } from "../lib/store-errors.js";
import { t } from "../lib/i18n.js";

// Tag manager: lists every tag with its snippet count; Rename and Delete apply to all snippets.
// Reads and writes metadata only (no snippet content).
export function mountTagsPanel(root, store, { onChanged }) {
  const el = (tag, props = {}, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };
  const btn = (label, onclick, props = {}) => el("button", { type: "button", textContent: label, onclick, ...props });

  async function changed() {
    await onChanged();
    await render();
  }

  function renameRow(li, { tag, count }) {
    const input = el("input", { type: "text", value: tag });
    const err = el("div", { className: "err", hidden: true });
    const save = btn(t("btnSave"), async () => {
      try {
        await store.renameTag(tag, input.value);
        await changed();
      } catch (e) {
        if (!(e instanceof StoreError)) throw e;
        err.textContent = STORE_ERROR_KEYS[e.code] ? t(STORE_ERROR_KEYS[e.code]) : e.code;
        err.hidden = false;
      }
    });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save.click(); if (e.key === "Escape") render(); });
    li.replaceChildren(input, save, btn(t("btnCancel"), render, { className: "cancel" }), err);
    input.focus();
    input.select();
  }

  function deleteRow(li, { tag, count }) {
    li.replaceChildren(
      el("span", { className: "tname", textContent: t("tagDeleteConfirm", [tag]) }),
      btn(t("btnCancel"), render, { className: "cancel" }),
      btn(t("btnDelete"), async () => { await store.deleteTag(tag); await changed(); }),
    );
  }

  async function render() {
    const rows = tagCounts(await store.listMeta());
    root.replaceChildren(el("h2", { textContent: t("tagsTitle") }));
    if (!rows.length) {
      root.append(el("p", { className: "placeholder", textContent: t("tagsEmpty") }));
      return;
    }
    const ul = el("ul", { className: "taglist" });
    for (const row of rows) {
      const li = el("li");
      li.append(
        el("span", { className: "tname", textContent: `${row.tag} (${row.count})` }),
        btn(t("btnRename"), () => renameRow(li, row)),
        btn(t("btnDelete"), () => deleteRow(li, row)),
      );
      ul.append(li);
    }
    root.append(ul);
  }

  return { render };
}
