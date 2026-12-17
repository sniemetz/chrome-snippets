// Snippets PWA, milestone 1: sign in with Dropbox, cache the snippets, search, copy.
// Snippet text reaches the page only through textContent / append(string) (test/pwa-guards.test.js enforces this).
import { openDb, createArea, createSnippetDb } from "./js/idb.js";
import { createSession } from "./js/session.js";
import { refreshRead } from "./js/refresh.js";
import { listItems, detailText } from "./js/view.js";
import { copySnippet, hasFormatting } from "./js/copy.js";
import { allTags } from "./lib/tags.js";
import { t } from "./js/strings.js";

const APP_KEY = "c3406m2riokk0lp"; // the extension's Dropbox app (public client id, PKCE, no secret)
const REDIRECT_URI = new URL("./", location.href).href; // registered on the Dropbox app: https://sniemetz.github.io/chrome-snippets/
const MAX_ROWS = 200;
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

const state = { snippets: [], query: "", tag: "", selectedId: null, syncing: false };
let session, db, area;

// ---- static texts
function applyStrings() {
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
const find = (id) => state.snippets.find((s) => s.id === id);

function renderTags() {
  const sel = $("tagSel");
  const tags = allTags(state.snippets);
  if (state.tag && !tags.includes(state.tag)) state.tag = "";
  sel.replaceChildren(el("option", { value: "" }, t("allTags")), ...tags.map((g) => el("option", { value: g }, g)));
  sel.value = state.tag;
}

function renderList() {
  const items = listItems(state.snippets, { query: state.query, tag: state.tag });
  const shown = items.slice(0, MAX_ROWS);
  $("list").replaceChildren(...shown.map((it) => el("li", { class: it.id === state.selectedId ? "row selected" : "row" },
    el("button", { class: "row-main", type: "button", onclick: () => copyById(it.id, "copy") },
      el("span", { class: "row-name" }, typeChip(it.type), it.name),
      el("span", { class: "row-preview" }, it.preview),
      el("span", { class: "row-tags" }, ...tagChips(it.tags))),
    el("button", { class: "row-details", type: "button", "aria-label": t("details"), onclick: () => openDetail(it.id) }, "›"))));
  const note = $("listNote");
  note.hidden = false;
  if (!state.snippets.length) note.textContent = t("empty");
  else if (!items.length) note.textContent = t("noMatch");
  else if (items.length > MAX_ROWS) note.textContent = t("more", { n: MAX_ROWS });
  else note.hidden = true;
}

// ---- copy
async function copyById(id, mode) {
  const sn = find(id);
  if (!sn) return;
  const res = await copySnippet(sn, mode);
  if (res === "failed") toast(t("copyFailed"));
  else if (res === "plain" && mode === "copy" && sn.type !== "text") toast(t("copiedPlain"));
  else toast(t("copied"));
}

// ---- detail (phone: full-screen over the list, with browser Back; tablet: right-hand pane)
function renderDetail() {
  const sn = find(state.selectedId);
  $("detailEmpty").hidden = !!sn;
  $("detailBody").hidden = !sn;
  document.body.classList.toggle("detail-open", !!sn);
  if (!sn) return;
  $("detailName").replaceChildren(typeChip(sn.type), sn.name);
  $("copyTextBtn").hidden = !hasFormatting(sn.type);
  $("detailMeta").replaceChildren(...tagChips(sn.tags));
  $("detailMeta").hidden = !sn.tags.length;
  $("detailContent").textContent = detailText(sn);
}
function openDetail(id) {
  const opening = !state.selectedId;
  state.selectedId = id;
  if (opening && !WIDE.matches) history.pushState({ detail: true }, "");
  renderDetail();
  renderList();
}
function closeDetail() {
  state.selectedId = null;
  renderDetail();
  renderList();
}

// ---- data
async function loadCache() {
  state.snippets = await db.all();
  if (state.selectedId && !find(state.selectedId)) state.selectedId = null;
  renderTags();
  renderList();
  renderDetail();
}

async function refresh() {
  if (state.syncing) return;
  state.syncing = true;
  $("refreshBtn").disabled = true;
  $("refreshBtn").textContent = t("refreshing");
  try {
    await refreshRead({ folder: session.folder, db, area });
    banner(null);
  } catch (err) {
    if (err?.name === "DropboxAuthError") banner(t("reauth"), { label: t("signInButton"), run: startSignIn });
    else banner(t("offline"));
  } finally {
    state.syncing = false;
    $("refreshBtn").disabled = false;
    $("refreshBtn").textContent = t("refresh");
    await loadCache();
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
    await session.complete(p.get("code"), p.get("state"));
    return null;
  } catch {
    return t("signInFailed");
  }
}

async function signOut() {
  if (!confirm(t("confirmSignOut"))) return;
  await session.signOut();
  state.snippets = [];
  state.selectedId = null;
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
  db = createSnippetDb(idb);
  session = createSession({ fetch: fetch.bind(globalThis), area, db, appKey: APP_KEY, redirectUri: REDIRECT_URI });

  $("signinBtn").onclick = startSignIn;
  $("refreshBtn").onclick = refresh;
  $("menuBtn").onclick = () => { const m = $("menu"); m.hidden = !m.hidden; $("menuBtn").setAttribute("aria-expanded", String(!m.hidden)); };
  $("signOutBtn").onclick = signOut;
  $("q").oninput = (e) => { state.query = e.target.value; renderList(); };
  $("tagSel").onchange = (e) => { state.tag = e.target.value; renderList(); };
  $("backBtn").onclick = () => { if (history.state?.detail) history.back(); else closeDetail(); };
  $("copyBtn").onclick = () => copyById(state.selectedId, "copy");
  $("copyTextBtn").onclick = () => copyById(state.selectedId, "text");
  addEventListener("popstate", () => { if (state.selectedId && !WIDE.matches) closeDetail(); });

  const signInError = await handleRedirectReturn();
  const status = await session.status();
  if (status === "signed-out") {
    show("signin");
    $("signinError").textContent = signInError ?? "";
    return;
  }
  show("main");
  const acct = await session.account();
  $("accountName").textContent = acct?.name ?? "";
  if (status === "reauth") banner(t("reauth"), { label: t("signInButton"), run: startSignIn });
  await loadCache();
  if (status === "ok" && navigator.onLine) await refresh();
}

main().catch(() => { show("signin"); $("signinError").textContent = t("signInFailed"); });
