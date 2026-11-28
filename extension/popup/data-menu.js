import { exportJson, exportFilename, parseFile, mergeAdditive, restoreList, importErrorMessage } from "../lib/importExport.js";
import { t } from "../lib/i18n.js";

const opts = () => ({ now: Date.now, uuid: () => crypto.randomUUID() });

export function mountDataMenu(root, store, { onStatus }) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = t("btnData");
  const menu = document.createElement("div");
  menu.className = "menu";
  menu.hidden = true;
  const file = document.createElement("input");
  file.type = "file";
  file.accept = ".json,application/json";
  file.hidden = true;
  root.append(btn, menu, file);

  let purpose = null; // "import" | "restore"
  const close = () => { menu.hidden = true; };
  const item = (label, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.onclick = fn;
    return b;
  };
  const showItems = () => {
    menu.replaceChildren(
      item(t("menuExport"), doExport),
      item(t("menuImport"), () => pick("import")),
      item(t("menuRestore"), () => pick("restore")),
    );
  };
  btn.onclick = (e) => {
    e.stopPropagation();
    if (menu.hidden) showItems();
    menu.hidden = !menu.hidden;
  };
  document.addEventListener("click", (e) => { if (!root.contains(e.target)) close(); });

  async function doExport() {
    close();
    const list = await store.list();
    const blob = new Blob([exportJson(list)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = exportFilename(new Date());
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    onStatus(t("exportDone", [String(list.length)]));
  }

  function pick(kind) {
    close();
    purpose = kind;
    file.value = "";
    file.click();
  }

  file.addEventListener("change", async () => {
    const f = file.files[0];
    if (!f) return;
    const parsed = parseFile(await f.text());
    if (!parsed.ok) { close(); onStatus(importErrorMessage(parsed, t), true); return; }
    if (purpose === "import") {
      close();
      const existing = await store.listMeta(); // names and tags only: no content is read
      const r = mergeAdditive(existing, parsed.snippets, opts());
      await store.addMany(r.snippets.slice(existing.length));
      onStatus(t("importDone", [String(r.added), String(r.skipped)]));
    } else {
      const current = (await store.listMeta()).length;
      const text = document.createElement("div");
      text.textContent = t("restoreConfirm", [String(current), String(parsed.snippets.length)]);
      const row = document.createElement("div");
      row.append(
        item(t("btnCancel"), close),
        item(t("btnReplace"), async () => {
          close();
          await store.replaceAll(restoreList(parsed.snippets, opts()));
          onStatus(t("restoreDone", [String(parsed.snippets.length)]));
        }),
      );
      menu.replaceChildren(text, row);
      menu.hidden = false;
    }
  });
}
