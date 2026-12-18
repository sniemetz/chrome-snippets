// Snippets PWA: sign in with Dropbox, sync the snippets with the extension's store and sync engine, search, copy.
// Snippet text reaches the page only through textContent / append(string) (test/pwa-guards.test.js enforces this).
import { openDb, createArea } from "./js/idb.js";
import { createData } from "./js/data.js";
import { createSession } from "./js/session.js";
import { createSyncer } from "./js/sync.js";
import { createEditor } from "./js/editor-state.js";
import { mountEditor } from "./js/editor.js";
import { mountTags } from "./js/tags-screen.js";
import { syncStatus, syncBanner } from "./js/status.js";
import { renderRich } from "./js/rich-view.js";
import { renderAttachments } from "./js/attachments-view.js";
import { withBusy } from "./js/busy.js";
import { itemsFromMeta, detailText } from "./js/view.js";
import { copySnippet, hasFormatting } from "./js/copy.js";
import { allTags } from "./lib/tags.js";
import { t, LOCALE } from "./js/strings.js";

const APP_KEY = "c3406m2riokk0lp"; // the extension's Dropbox app (public client id, PKCE, no secret)
const REDIRECT_URI = new URL("./", location.href).href; // registered on the Dropbox app: https://sniemetz.github.io/chrome-snippets/
const MAX_ROWS = 200;
const SEARCH_DELAY = 150;
const WIDE = matchMedia("(min-width: 900px)");

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
};

// metas: every snippet's meta (for the tag list); items: the rows for the current query and tag; selected: the open snippet.
// The type-switch notices are looked up by the shared converter; naming them here keeps every string key visible to the guard test.
const NOTICES = {
  noticeMdToHtml: t("noticeMdToHtml"), noticeToMd: t("noticeToMd"),
  noticeToRich: t("noticeToRich"), noticeToRichLossy: t("noticeToRichLossy"), noticeFromRich: t("noticeFromRich"), noticeRichToHtml: t("noticeRichToHtml"),
};
const editorT = (k, v) => NOTICES[k] ?? t(k, v);

const state = { metas: [], items: [], query: "", tag: "", selectedId: null, selected: null, syncing: false };
let session, area, store, syncer;
let editorView = null; // { handle, id } while the editor is open

// ---- static texts
function applyStrings() {
  if (LOCALE) document.documentElement.lang = LOCALE;
  for (const n of document.querySelectorAll("[data-s]")) n.textContent = t(n.dataset.s);
  for (const n of document.querySelectorAll("[data-s-label]")) n.setAttribute("aria-label", t(n.dataset.sLabel));
  for (const n of document.querySelectorAll("[data-s-placeholder]")) n.setAttribute("placeholder", t(n.dataset.sPlaceholder));
}

// ---- small UI helpers
let toastTimer;
function toast(text) {
  const n = $("toast");
  n.textContent = text;
  n.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { n.hidden = true; }, 1800);
}
function banner(text, action) {
  $("banner").hidden = !text;
  $("bannerText").textContent = text ?? "";
  const b = $("bannerBtn");
  b.hidden = !action;
  b.onclick = action ? action.run : null;
  if (action) b.textContent = action.label;
}
function show(view) {
  $("signin").hidden = view !== "signin";
  $("main").hidden = view !== "main";
}

// ---- type chip (in front of the name) and tag chips
const typeLabel = (type) => {
  switch (type) {
    case "rich": return t("typeRich");
    case "html": return t("typeHtml");
    case "md": return t("typeMd");
    default: return t("typeText");
  }
};
const typeChip = (type) => el("span", { class: "badge" }, typeLabel(type));
const tagChips = (tags) => tags.map((g) => el("span", { class: "tag" }, g));

// ---- list
function renderTags() {
  const sel = $("tagSel");
  const tags = allTags(state.metas);
  if (state.tag && !tags.includes(state.tag)) state.tag = "";
  sel.replaceChildren(el("option", { value: "" }, t("allTags")), ...tags.map((g) => el("option", { value: g }, g)));
  sel.value = state.tag;
}

function renderList() {
  const items = state.items;
  const shown = items.slice(0, MAX_ROWS);
  $("list").replaceChildren(...shown.map((it) => el("li", { class: it.id === state.selectedId ? "row selected" : "row" },
    el("button", { class: "row-main", type: "button", onclick: () => copyById(it.id, "copy") },
      el("span", { class: "row-name" }, typeChip(it.type), it.name),
      el("span", { class: "row-preview" }, it.preview),
      el("span", { class: "row-tags" }, ...tagChips(it.tags))),
    el("button", { class: "row-details", type: "button", "aria-label": t("details"), onclick: () => openDetail(it.id) }, "›"))));
  const note = $("listNote");
  note.hidden = false;
  if (!state.metas.length) note.textContent = t("empty");
  else if (!items.length) note.textContent = t("noMatch");
  else if (items.length > MAX_ROWS) note.textContent = t("more", { n: MAX_ROWS });
  else note.hidden = true;
}

// Rows for the current query and tag. Results that arrive out of order are dropped.
let searchSeq = 0;
async function loadItems() {
  const seq = ++searchSeq;
  const found = await store.search({ query: state.query, tag: state.tag });
  if (seq !== searchSeq) return;
  state.items = itemsFromMeta(found);
  renderList();
}
let searchTimer;
function scheduleSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { loadItems().catch(() => {}); }, SEARCH_DELAY);
}

// ---- copy
async function copyById(id, mode) {
  const sn = await store.get(id);
  if (!sn) return;
  const res = await copySnippet(sn, mode);
  if (res === "failed") toast(t("copyFailed"));
  else if (res === "plain" && mode === "copy" && sn.type !== "text") toast(t("copiedPlain"));
  else toast(t("copied"));
}

// ---- detail (phone: full-screen over the list, with browser Back; tablet: right-hand pane)
function renderDetail() {
  const sn = state.selected;
  $("detailEmpty").hidden = !!sn;
  $("detailBody").hidden = !sn;
  document.body.classList.toggle("detail-open", !!sn);
  if (!sn) return;
  $("detailName").replaceChildren(typeChip(sn.type), sn.name);
  $("copyTextBtn").hidden = !hasFormatting(sn.type);
  $("detailMeta").replaceChildren(...tagChips(sn.tags));
  $("detailMeta").hidden = !sn.tags.length;
  const rich = sn.type === "rich";
  $("detailContent").hidden = rich;
  $("detailRich").hidden = !rich;
  if (rich) renderRich($("detailRich"), sn.content);
  else $("detailContent").textContent = detailText(sn);
  // The main view is only shown while signed in, so linked is true here; offline disables the actions.
  renderAttachments($("detailAttachments"), { snippet: sn, api: session.attachments, linked: true, online: navigator.onLine, t, toast, busy: (fn) => withBusy(t("attachmentDeleting"), fn), onChange: reloadSelected });
}
// An attachment action changed the stored snippet (its attachments only): re-read it for the open detail view.
async function reloadSelected(id) {
  if (state.selectedId !== id) return;
  state.selected = (await store.get(id)) ?? state.selected;
  renderDetail();
}
async function openDetail(id) {
  const sn = await store.get(id);
  if (!sn) return;
  const opening = !state.selectedId;
  state.selectedId = id;
  state.selected = sn;
  if (opening && !WIDE.matches) history.pushState({ detail: true }, "");
  renderDetail();
  renderList();
}
function closeDetail() {
  state.selectedId = null;
  state.selected = null;
  renderDetail();
  renderList();
}

// ---- editor (phone: covers the screen, browser Back = Cancel; tablet: right-hand pane)
let skipPop = false; // a popstate we caused ourselves (closing the editor) must not also close the detail view
async function openEditor(id, { keepHistory = false } = {}) {
  // A reload keeps the editor's history entry; when there is nothing to reopen (the snippet is gone), drop it.
  const giveUp = () => { if (keepHistory && !WIDE.matches && history.state?.editor) { skipPop = true; history.back(); } };
  const snippet = id ? await store.get(id) : null;
  if (id && !snippet) return giveUp();
  if (editorView) return;
  const editor = createEditor({ store, snippet, t: editorT });
  const pane = $("editorPane");
  pane.hidden = false;
  document.body.classList.add("editing");
  const handle = mountEditor(pane, {
    editor, tags: allTags(state.metas), t,
    attach: { api: session.attachments, busy: (fn) => withBusy(t("attachmentDeleting"), fn), state: () => ({ linked: true, online: navigator.onLine }) },
    onSaved: (sn) => finishEditor({ savedId: sn.id, wasNew: !editorView.id }),
    onDeleted: () => finishEditor({ deleted: true }),
    onClose: () => finishEditor({}),
    onReload: () => { const cur = editorView?.id; unmountEditor("keep"); if (cur) openEditor(cur, { keepHistory: true }); },
    doc: document,
  });
  editorView = { handle, id: snippet?.id ?? null, history: !WIDE.matches };
  if (editorView.history && !keepHistory) history.pushState({ editor: true }, "");
}
// How the editor's history entry is dealt with on a phone: "back" (cancel, or saved from an open detail), "keep" (reopening),
// "detail" (a new snippet was saved: its entry becomes the detail view), "list" (deleted: also leave the detail entry).
function unmountEditor(how = "back") {
  if (!editorView) return;
  const { handle, history: pushed } = editorView;
  editorView = null;
  handle.unmount();
  $("editorPane").hidden = true;
  document.body.classList.remove("editing");
  if (!pushed || how === "keep" || !history.state?.editor) return;
  if (how === "detail") history.replaceState({ detail: true }, "");
  else { skipPop = true; history.go(how === "list" ? -2 : -1); }
}
async function finishEditor({ savedId, wasNew, deleted }) {
  unmountEditor(deleted ? "list" : savedId && wasNew ? "detail" : "back");
  if (deleted) { state.selectedId = null; state.selected = null; }
  else if (savedId) state.selectedId = savedId;
  await loadCache();
  if ((savedId || deleted) && navigator.onLine) refresh(); // push the change right away; offline, it waits for the next open or Refresh
}
// After a sync: the open snippet may have changed or vanished.
async function checkEditorAfterSync() {
  if (!editorView?.id) return;
  const meta = (await store.listMeta()).find((m) => m.id === editorView.id);
  editorView.handle.externalChange(meta);
}

// ---- tag manager (covers the screen; Done closes it)
let tagsView = null;
function openTags() {
  if (tagsView || editorView) return;
  $("menu").hidden = true;
  $("tagsPane").hidden = false;
  document.body.classList.add("tags-open");
  tagsView = mountTags($("tagsPane"), {
    store, t,
    onChanged: async () => { await loadCache(); if (navigator.onLine) refresh(); },
    onClose: closeTags,
  });
}
function closeTags() {
  if (!tagsView) return;
  tagsView.unmount();
  tagsView = null;
  $("tagsPane").hidden = true;
  document.body.classList.remove("tags-open");
}

// ---- data
async function loadCache() {
  state.metas = await store.listMeta();
  renderTags();
  await loadItems();
  state.selected = state.selectedId ? await store.get(state.selectedId) ?? null : null;
  if (!state.selected) state.selectedId = null;
  renderDetail();
  renderList();
}

// Header status line, the guard dialog and the skipped-files note, from the stored sync record.
const decisionHelp = (reason) => {
  if (reason === "folder-empty") return t("decisionHelpFolderEmpty");
  if (reason === "local-empty") return t("decisionHelpLocalEmpty");
  return t("decisionHelpCount");
};
async function renderStatus() {
  const st = await syncer.state();
  const s = syncStatus({ ...st, syncing: state.syncing }, { online: navigator.onLine, now: Date.now() });
  const line = $("syncLine");
  line.textContent = s.detail?.skipped ? `${s.text}. ${t("syncSkipped", { n: s.detail.skipped })}` : s.text;
  line.classList.toggle("attention", s.kind === "error" || s.kind === "reauth" || s.kind === "decision");
  const d = s.kind === "decision" ? s.detail : null;
  $("decision").hidden = !d;
  if (d) {
    $("decisionCount").textContent = t("decisionCount", { n: d.conflicts });
    $("decisionHelp").textContent = decisionHelp(d.reason);
  }
}

// Runs may overlap (a save during a running sync): the syncer queues the later one after the earlier, so the edit is pushed.
let running = 0;
async function refresh(opts = {}) {
  running++;
  state.syncing = true;
  $("refreshBtn").disabled = true;
  $("refreshBtn").textContent = t("refreshing");
  renderStatus().catch(() => {});
  try {
    const kind = syncBanner(await syncer.run(opts));
    if (kind === "reauth") banner(t("reauth"), { label: t("signInButton"), run: startSignIn });
    else if (kind === "offline") banner(t("offline"));
    else banner(null);
  } catch (err) {
    if (err?.name === "DropboxAuthError") banner(t("reauth"), { label: t("signInButton"), run: startSignIn });
    else banner(t("offline"));
  } finally {
    running--;
    if (!running) {
      state.syncing = false;
      $("refreshBtn").disabled = false;
      $("refreshBtn").textContent = t("refresh");
    }
    await loadCache();
    await renderStatus();
    await checkEditorAfterSync();
  }
}

// ---- sign in / out
async function startSignIn() {
  $("signinBtn").disabled = true;
  $("signinBtn").textContent = t("signingIn");
  try {
    location.href = await session.begin();
  } catch {
    $("signinBtn").disabled = false;
    $("signinBtn").textContent = t("signInButton");
    $("signinError").textContent = t("signInFailed");
  }
}

// Dropbox sends the browser back with ?code=&state= (or ?error=). Clean the URL first so a reload does not reuse them.
async function handleRedirectReturn() {
  const p = new URLSearchParams(location.search);
  if (!p.has("code") && !p.has("error")) return null;
  history.replaceState(null, "", location.pathname);
  if (p.has("error")) return t("signInDenied");
  try {
    const acct = await session.complete(p.get("code"), p.get("state"));
    if (acct) await syncer.markLinked(acct);
    return null;
  } catch {
    return t("signInFailed");
  }
}

async function signOut() {
  if (!confirm(t("confirmSignOut"))) return;
  unmountEditor(); // an open editor would otherwise save into the signed-out store
  await session.signOut();
  closeTags();
  state.metas = [];
  state.items = [];
  state.selectedId = null;
  state.selected = null;
  $("menu").hidden = true;
  banner(null);
  show("signin");
}

// ---- service worker, storage
async function setupServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  const reg = await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
  const offer = (worker) => {
    $("updateBanner").hidden = false;
    $("updateBtn").onclick = () => worker.postMessage("SKIP_WAITING");
  };
  if (reg.waiting && hadController) offer(reg.waiting);
  reg.addEventListener("updatefound", () => {
    const w = reg.installing;
    w?.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) offer(w); });
  });
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadController) location.reload(); });
}

// ---- boot
async function main() {
  applyStrings();
  setupServiceWorker().catch(() => {});
  navigator.storage?.persist?.().catch(() => {});

  const idb = await openDb();
  area = createArea(idb);
  const data = createData(area);
  store = data.store;
  session = createSession({ fetch: fetch.bind(globalThis), area, appKey: APP_KEY, redirectUri: REDIRECT_URI, wipeCache: data.wipeCache, clearAll: data.clearAll, store });
  syncer = createSyncer({ store, folder: session.folder, area });

  $("signinBtn").onclick = startSignIn;
  $("refreshBtn").onclick = () => refresh();
  $("tagsBtn").onclick = openTags;
  $("newBtn").onclick = () => openEditor(null);
  $("editBtn").onclick = () => openEditor(state.selectedId);
  $("folderWinsBtn").onclick = () => refresh({ resolve: "folder" });
  $("localWinsBtn").onclick = () => refresh({ resolve: "local" });
  addEventListener("online", () => { if (!$("main").hidden) { renderDetail(); refresh(); } });
  addEventListener("offline", () => { if (!$("main").hidden) { renderDetail(); renderStatus().catch(() => {}); } });
  $("menuBtn").onclick = () => { const m = $("menu"); m.hidden = !m.hidden; $("menuBtn").setAttribute("aria-expanded", String(!m.hidden)); };
  $("signOutBtn").onclick = signOut;
  $("q").oninput = (e) => { state.query = e.target.value; scheduleSearch(); };
  $("tagSel").onchange = (e) => { state.tag = e.target.value; loadItems().catch(() => {}); };
  $("backBtn").onclick = () => { if (history.state?.detail) history.back(); else closeDetail(); };
  $("copyBtn").onclick = () => copyById(state.selectedId, "copy");
  $("copyTextBtn").onclick = () => copyById(state.selectedId, "text");
  addEventListener("popstate", () => {
    if (skipPop) { skipPop = false; return; }
    if (editorView) {
      // Back while editing = Cancel. Clean: the editor closes (its entry is already gone). Unsaved changes: stay and ask.
      editorView.history = false;
      if (editorView.handle.requestCancel() === "needs-confirm") { editorView.history = true; history.pushState({ editor: true }, ""); }
      return;
    }
    if (state.selectedId && !WIDE.matches) closeDetail();
  });

  const signInError = await handleRedirectReturn();
  const status = await session.status();
  if (status === "signed-out") {
    show("signin");
    $("signinError").textContent = signInError ?? "";
    return;
  }
  show("main");
  const acct = await session.account();
  if (status === "ok" && acct && !(await syncer.state()).linked) await syncer.markLinked(acct);
  $("accountName").textContent = acct?.name ?? "";
  if (status === "reauth") banner(t("reauth"), { label: t("signInButton"), run: startSignIn });
  await loadCache();
  await renderStatus();
  if (status === "ok" && navigator.onLine) await refresh();
}

main().catch(() => { show("signin"); $("signinError").textContent = t("signInFailed"); });
