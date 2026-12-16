import { createStore } from "../lib/store.js";
import { openPalette } from "../lib/overlay.js";
import { t } from "../lib/i18n.js";
import { createMenus, paletteStrings } from "../lib/menus.js";
import { analyzeSelection } from "../lib/add-selection.js";
import { handleMessage } from "../lib/messages.js";
import { originPattern, isPermissionError } from "../lib/paste-target.js";
import { centeredPosition } from "../lib/position.js";
import { freeName } from "../lib/name-clash.js";
import { createSyncState, INTERVALS, accountCheck } from "../lib/sync-state.js";
import { createDropbox } from "../lib/dropbox.js";
import { createDropboxAuth, makePkce, buildAuthUrl } from "../lib/dropbox-auth.js";
import { createPending } from "../lib/dropbox-pending.js";
import { DROPBOX_APP_KEY } from "../lib/dropbox-config.js";
import { runSync } from "../lib/sync-engine.js";

const store = createStore(chrome.storage.local);
const syncState = createSyncState(chrome.storage.local);
const MANAGER_URL = "popup/popup.html?view=window";
// Outer window size = 600 x 445 content plus window chrome (adjust after manual check).
const WIN = { width: 616, height: 490 };

// Menu titles follow the browser language: build them on install/update and on every browser start.
chrome.runtime.onInstalled.addListener(() => {
  ensureAlarm();
  createMenus(chrome.contextMenus, t);
});

// Short visible feedback on the toolbar icon (no popup is open when a menu item is clicked).
function flashBadge(text, title) {
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color: text === "OK" ? "#166534" : "#b91c1c" });
  if (title) chrome.action.setTitle({ title });
  setTimeout(() => {
    chrome.action.setTitle({ title: t("actionTitle") });
    syncBadge();
  }, 3000);
}

// ---------- Dropbox sync (see docs/superpowers/specs/2026-11-21-cloud-sync-design.md) ----------
const SYNC_ALARM = "sync";
const DEBOUNCE_MS = 2000;
let chain = Promise.resolve();
let plainQueued = false;
let debounceTimer;

// "!" while sync needs the user (permission lost or a decision pending); otherwise empty.
async function syncBadge() {
  const { linked, status } = await syncState.get();
  const attention = linked && (status === "paused" || status === "needs-decision" || status === "error");
  chrome.action.setBadgeText({ text: attention ? "!" : "" });
  if (attention) chrome.action.setBadgeBackgroundColor({ color: "#b91c1c" });
}

const dropboxAuth = () => createDropboxAuth({ fetch: (...a) => fetch(...a), area: chrome.storage.local, appKey: DROPBOX_APP_KEY });
const dropboxAdapter = () => createDropbox({ fetch: (...a) => fetch(...a), auth: dropboxAuth() });

const dropboxPending = () => createPending({ area: chrome.storage.local });

// Step 1 of the code-paste sign-in: PKCE verifier is persisted (the worker may be killed before the user pastes).
async function dropboxBegin(mode) {
  if (!DROPBOX_APP_KEY) throw new Error("Dropbox app key not configured");
  const { verifier, challenge } = await makePkce();
  await dropboxPending().begin(verifier, mode === "signin" ? "signin" : "link");
  return buildAuthUrl({ appKey: DROPBOX_APP_KEY, challenge });
}

// Step 2: exchange the pasted code; stores tokens only on success. The pending verifier is dropped once Dropbox
// answered (success or refusal); on a network failure it is kept so the user can press Connect again.
async function dropboxSignIn(rawCode) {
  if (!DROPBOX_APP_KEY) throw new Error("Dropbox app key not configured");
  const code = typeof rawCode === "string" ? rawCode.trim() : "";
  if (!code) throw new Error("Paste the code from Dropbox");
  const pending = dropboxPending();
  const p = await pending.get();
  if (!p) throw new Error("Start the Dropbox sign-in again");
  try {
    await dropboxAuth().signIn(code, p.verifier);
  } catch (err) {
    if (!err?.network) await pending.clear();
    throw err;
  }
  await pending.clear();
}

async function doSync(opts) {
  try {
    const st = await syncState.get();
    if (!st.linked) return;
    await syncState.set({ syncing: true }); // panel shows a spinner; cleared in finally
    try {
      await runSync({ store, folder: dropboxAdapter(), state: syncState, ...opts });
    } catch (err) {
      console.warn("Sync failed:", err);
      await syncState.set({ status: "error", code: "SYNC_FAILED", message: String(err?.message ?? err) });
    }
    await syncState.set({ syncing: false });
    await syncBadge();
  } catch (err) {
    console.warn("Sync bookkeeping failed:", err);
    try { await syncState.set({ syncing: false }); } catch { /* storage unavailable */ }
  }
}

// Everything that touches sync state runs here, one task at a time. A failing task never
// stops later ones.
function exclusive(task) {
  const run = chain.then(task);
  chain = run.catch(() => {});
  return run;
}

// Several plain triggers waiting for the same slot collapse into one run.
function enqueue(opts = {}) {
  const plain = Object.keys(opts).length === 0;
  if (plain) {
    if (plainQueued) return chain;
    plainQueued = true;
  }
  return exclusive(() => {
    if (plain) plainQueued = false;
    return doSync(opts);
  });
}

async function ensureAlarm({ force = false } = {}) {
  const { linked, intervalMin } = await syncState.get();
  if (!linked) { await chrome.alarms.clear(SYNC_ALARM); return; }
  const existing = await chrome.alarms.get(SYNC_ALARM);
  if (force || !existing || existing.periodInMinutes !== intervalMin) {
    await chrome.alarms.create(SYNC_ALARM, { periodInMinutes: intervalMin });
  }
}

async function handleSyncMessage(msg) {
  switch (msg.type) {
    case "sync-now":
      await enqueue();
      return { ok: true };
    case "sync-decide":
      if (msg.choice === "folder" || msg.choice === "local") await enqueue({ resolve: msg.choice });
      return { ok: true };
    case "sync-set-interval": {
      if (!INTERVALS.some((i) => i.min === msg.min)) return { ok: false };
      await syncState.set({ intervalMin: msg.min });
      await ensureAlarm({ force: true });
      return { ok: true };
    }
    case "sync-dropbox-begin":
      try {
        return { ok: true, url: await dropboxBegin(msg.mode) };
      } catch (err) {
        return { ok: false, error: String(err?.message ?? err) };
      }
    case "sync-dropbox-pending": {
      const p = await dropboxPending().get();
      return { ok: true, mode: p ? p.mode : null };
    }
    case "sync-dropbox-cancel":
      await dropboxPending().clear();
      return { ok: true };
    case "sync-link-dropbox":
      return exclusive(async () => {
        try {
          await dropboxSignIn(msg.code); // sign in first: a failure leaves the existing link untouched
        } catch (err) {
          return { ok: false, error: String(err?.message ?? err), retry: err?.network === true };
        }
        const prior = await syncState.get();
        const priorDropbox = prior.linked && prior.backend === "dropbox";
        try {
          const acct = await dropboxAdapter().account();
          if (!acct.id) throw new Error("Could not verify the Dropbox account"); // no id, no link: the id is the identity
          await syncState.clear();
          await syncState.set({ linked: true, backend: "dropbox", account: acct.name, accountId: acct.id });
          await ensureAlarm({ force: true });
          await doSync({ firstLink: true });
          return { ok: true };
        } catch (err) {
          // Link not made: drop the tokens just stored. An existing Dropbox link is paused, not kept on unverified tokens.
          await dropboxAuth().clear();
          if (priorDropbox) await syncState.set({ status: "paused", code: "SIGNIN_NEEDED", message: "" });
          return { ok: false, error: String(err?.message ?? err) };
        }
      });
    case "sync-signin-dropbox":
      return exclusive(async () => {
        const st = await syncState.get();
        if (!(st.linked && st.backend === "dropbox")) return { ok: false, code: "NOT_LINKED", error: "Not linked to Dropbox" };
        try {
          await dropboxSignIn(msg.code);
        } catch (err) {
          return { ok: false, error: String(err?.message ?? err), retry: err?.network === true };
        }
        // Refuse a different account (or an unverifiable one): syncing would delete local snippets.
        let acct = null;
        try { acct = await dropboxAdapter().account(); } catch { /* treated as unverified */ }
        const verdict = accountCheck(st, acct); // by account_id; a link made before ids were stored adopts it once by name
        if (verdict === "unverified" || verdict === "mismatch") {
          await dropboxAuth().clear();
          await syncState.set({ status: "paused", code: "SIGNIN_NEEDED", message: "" });
          await syncBadge();
          return verdict === "unverified"
            ? { ok: false, code: "ACCOUNT_UNVERIFIED", error: "Could not verify the Dropbox account. Try again, or unlink first." }
            : { ok: false, code: "ACCOUNT_MISMATCH", error: "Signed in as a different Dropbox account. Unlink first to switch accounts." };
        }
        await syncState.set({ status: "ok", code: "", message: "", account: acct.name, accountId: acct.id });
        await syncBadge();
        enqueue();
        return { ok: true };
      });
    case "sync-unlink":
      return exclusive(async () => {
        await dropboxPending().clear();
        const auth = dropboxAuth();
        await auth.revoke();
        await auth.clear();
        await syncState.clear();
        await chrome.alarms.clear(SYNC_ALARM);
        await syncBadge();
        return { ok: true };
      });
    default:
      return { ok: false };
  }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (!Object.keys(changes).some((k) => k === "meta" || k.startsWith("c:"))) return;
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => enqueue(), DEBOUNCE_MS);
});
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === SYNC_ALARM) enqueue(); });
chrome.idle.onStateChanged.addListener((state) => { if (state === "active") enqueue(); });
chrome.runtime.onStartup.addListener(async () => { createMenus(chrome.contextMenus, t); await ensureAlarm(); await syncBadge(); enqueue(); });
// A worker killed mid-run leaves syncing=true; a fresh worker has nothing running, queued first.
exclusive(async () => {
  const st = await syncState.get();
  if (st.syncing) await syncState.set({ syncing: false });
}).catch(() => {});
ensureAlarm();

// Opens the palette in the clicked frame. A cross-origin frame (e.g. an iframe inside a wrapper
// page) is refused without host permission: fall back to the top page in copy-only mode.
async function injectPalette(tabId, frameId) {
  const metas = await store.listMeta();
  const strings = paletteStrings(t);
  const inject = (id, options) =>
    chrome.scripting.executeScript({ target: { tabId, frameIds: [id] }, func: openPalette, args: [metas, { ...options, strings }] });
  try {
    await inject(frameId, {});
    return;
  } catch (err) {
    console.warn("Snippet palette unavailable in this frame:", err?.message ?? err);
    if (frameId === 0 || !isPermissionError(err)) {
      await openManager(); // restricted page (chrome://, Web Store): the manager can still copy snippets
      return;
    }
  }
  try {
    await inject(0, { copyOnly: true });
  } catch (err) {
    console.warn("Snippet palette unavailable on this page:", err?.message ?? err);
    await openManager();
  }
}

// Opt-in: ask Chrome for host access to the origin of the clicked frame.
async function allowSite(info) {
  const pattern = originPattern(info.frameUrl || info.pageUrl);
  if (!pattern) {
    flashBadge("!", t("badgeCannotAllow"));
    return;
  }
  try {
    const granted = await chrome.permissions.request({ origins: [pattern] });
    flashBadge(granted ? "OK" : "!", granted ? t("badgeAllowed", [pattern]) : t("badgeNotGranted"));
  } catch (err) {
    console.warn("Permission request failed:", err?.message ?? err);
    flashBadge("!", t("badgePermissionFailed"));
  }
}

async function openManager(panel) {
  // Hint for the manager: open straight on this panel (picked up at boot or via storage.onChanged).
  if (panel === "sync") await chrome.storage.session.set({ openPanel: "sync" });
  const { windowId } = await chrome.storage.session.get("windowId");
  if (windowId !== undefined) {
    try {
      await chrome.windows.update(windowId, { focused: true });
      return;
    } catch {
      // window is gone; fall through and create a new one
    }
  }
  let parent;
  try {
    parent = await chrome.windows.getLastFocused({ windowTypes: ["normal"] });
  } catch {
    parent = undefined; // let Chrome place the window
  }
  const win = await chrome.windows.create({ type: "popup", url: MANAGER_URL, ...WIN, ...centeredPosition(parent, WIN) });
  await chrome.storage.session.set({ windowId: win.id });
}

// A new entry with a name and content is saved as a snippet; a taken name becomes "Name (2)".
async function saveDraft(d) {
  const name = String(d?.name ?? "").trim();
  const content = String(d?.content ?? "");
  if (!name || !content.trim()) return { ok: false };
  const metas = await store.listMeta();
  const saved = await store.add({ name: freeName(name, metas.map((m) => m.name)), content, tags: Array.isArray(d.tags) ? d.tags : [], type: d.type });
  await chrome.storage.session.set({ autosaved: saved.name });
  return { ok: true, snippet: saved };
}

chrome.windows.onRemoved.addListener(async (id) => {
  const { windowId } = await chrome.storage.session.get("windowId");
  if (windowId === id) await chrome.storage.session.remove("windowId");
});

// The selection's HTML, read in the clicked frame (the menu click grants activeTab). "" where injection is impossible (chrome:// pages).
async function selectionHtml(tab, frameId) {
  if (tab?.id === undefined) return "";
  try {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [frameId ?? 0] },
      func: () => {
        const sel = getSelection();
        const box = document.createElement("div");
        for (let i = 0; i < (sel?.rangeCount ?? 0); i++) box.appendChild(sel.getRangeAt(i).cloneContents());
        // Like a clipboard copy: relative links and image paths become absolute (the Rich sanitizer drops relative links).
        for (const a of box.querySelectorAll("a[href]")) a.setAttribute("href", a.href);
        for (const i of box.querySelectorAll("img[src]")) i.setAttribute("src", i.src);
        return box.innerHTML;
      },
    });
    return typeof r?.result === "string" ? r.result : "";
  } catch {
    return "";
  }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "paste" && tab?.id !== undefined) {
    await injectPalette(tab.id, info.frameId ?? 0);
  } else if (info.menuItemId === "allow") {
    await allowSite(info);
  } else if (info.menuItemId === "add") {
    // Set the selection first: an already-open manager picks it up via storage.onChanged.
    const html = await selectionHtml(tab, info.frameId);
    await chrome.storage.session.set({ pendingNew: analyzeSelection({ text: info.selectionText ?? "", html }) });
    await openManager();
  } else if (info.menuItemId === "open") {
    await openManager();
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "open-palette") return;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.id !== undefined) await injectPalette(tab.id, 0);
});

// Palette (injected into pages) asks for search results and for one snippet body at a time.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (typeof msg?.type === "string" && msg.type.startsWith("sync-")) {
    // Sync control comes from extension pages only (the palette runs inside web pages).
    if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return false;
    handleSyncMessage(msg).then(sendResponse, () => sendResponse({ ok: false }));
    return true;
  }
  if (msg && msg.type === "draft-save") {
    // Sent by the manager/toolbar page as it closes or loses focus; the worker outlives the page, so the write finishes.
    if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return false;
    saveDraft(msg.draft).then(sendResponse, () => sendResponse({ ok: false }));
    return true;
  }
  if (msg && msg.type === "open-manager") {
    openManager(msg.panel).then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }
  handleMessage(store, msg).then(sendResponse, () => sendResponse(undefined));
  return true;
});
