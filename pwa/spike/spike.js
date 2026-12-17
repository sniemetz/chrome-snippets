// Throwaway spike (see docs/superpowers/specs/2026-12-17-mobile-pwa-design.md). Removed before the milestone 1 release.
import { createDropboxAuth, makePkce, buildAuthUrl } from "../lib/dropbox-auth.js";
import { createDropbox } from "../lib/dropbox.js";
import { copyHtml, copyRaw } from "../lib/clipboard.js";

const REAL_KEY = "c3406m2riokk0lp";
const TOKEN_URL = "https://api.dropboxapi.com/oauth2/token";
const $ = (id) => document.getElementById(id);
const log = (msg) => {
  const line = `${new Date().toTimeString().slice(0, 8)} ${msg}`;
  $("log").textContent += `${line}\n`;
  console.log(line);
};
const run = (fn) => async () => { try { await fn(); } catch (e) { log(`ERROR ${e?.name}: ${e?.message}`); } };

// chrome.storage-like area on localStorage
const lsArea = (prefix) => ({
  async get(keys) {
    const out = {};
    for (const k of [].concat(keys)) {
      const v = localStorage.getItem(prefix + k);
      if (v !== null) out[k] = JSON.parse(v);
    }
    return out;
  },
  async set(obj) { for (const [k, v] of Object.entries(obj)) localStorage.setItem(prefix + k, JSON.stringify(v)); },
  async remove(keys) { for (const k of [].concat(keys)) localStorage.removeItem(prefix + k); },
});

const realArea = lsArea("spike.real.");
const realAuth = createDropboxAuth({ fetch: fetch.bind(window), area: realArea, appKey: REAL_KEY });
const realDropbox = createDropbox({ fetch: fetch.bind(window), auth: realAuth });
// Throwaway app (redirect flow): tokens kept so the API test can run without copying a code.
const throwArea = lsArea("spike.throw.");
const makeThrow = (key) => {
  const auth = createDropboxAuth({ fetch: fetch.bind(window), area: throwArea, appKey: key });
  return { auth, dropbox: createDropbox({ fetch: fetch.bind(window), auth }) };
};
const standalone = () => (matchMedia("(display-mode: standalone)").matches ? "standalone" : "browser tab");
const pageUrl = () => location.origin + location.pathname;

$("env").textContent = `display-mode: ${standalone()}\npage: ${pageUrl()}\nUA: ${navigator.userAgent}`;

// 1. code-paste with the real app
$("signinReal").onclick = run(async () => {
  const { verifier, challenge } = await makePkce();
  localStorage.setItem("spike.verifier", verifier);
  window.open(buildAuthUrl({ appKey: REAL_KEY, challenge }), "_blank");
  log("opened Dropbox; paste the code and press Connect");
});
$("connect").onclick = run(async () => {
  const verifier = localStorage.getItem("spike.verifier");
  if (!verifier) throw new Error("no verifier; press Open Dropbox first");
  try {
    await realAuth.signIn($("code").value.trim(), verifier);
  } finally {
    localStorage.removeItem("spike.verifier");
  }
  const acct = await realDropbox.account();
  log(`signed in (code-paste): ${acct.name} / ${acct.id}`);
});

// 2. redirect flow with a throwaway app
$("signinRedirect").onclick = run(async () => {
  const key = $("rkey").value.trim();
  if (!key) throw new Error("enter the throwaway app key");
  const { verifier, challenge } = await makePkce();
  localStorage.setItem("spike.redirect", JSON.stringify({ verifier, key }));
  const p = new URLSearchParams({
    client_id: key, response_type: "code", code_challenge: challenge, code_challenge_method: "S256",
    token_access_type: "offline", redirect_uri: pageUrl(),
  });
  log("navigating to Dropbox (same window)");
  location.href = `https://www.dropbox.com/oauth2/authorize?${p}`;
});

run(async () => {
  const code = new URLSearchParams(location.search).get("code");
  if (!code) return;
  log(`REDIRECT LANDED. display-mode: ${standalone()}`);
  const saved = JSON.parse(localStorage.getItem("spike.redirect") || "null");
  log(`verifier in localStorage here: ${saved ? "yes" : "NO"}`);
  history.replaceState(null, "", pageUrl());
  localStorage.removeItem("spike.redirect");
  if (!saved) return;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: saved.verifier, client_id: saved.key, redirect_uri: pageUrl() }).toString(),
  });
  const body = await res.json().catch(() => ({}));
  log(`token exchange: ${res.status}${body.error ? " " + body.error : ""}; refresh token: ${body.refresh_token ? "yes" : "no"}`);
  if (res.ok && body.refresh_token) {
    await throwArea.set({ dropboxAuth: { refresh: body.refresh_token, access: body.access_token, expiresAt: Date.now() + body.expires_in * 1000, invalid: false } });
    localStorage.setItem("spike.throw.key", saved.key);
    const acct = await makeThrow(saved.key).dropbox.account();
    log(`signed in (redirect, throwaway app): ${acct.name} / ${acct.id}`);
  }
})();

// 3. API from the browser (real app)
$("api").onclick = run(async () => {
  let dropbox = realDropbox;
  if (!(await realAuth.hasLink())) {
    const key = localStorage.getItem("spike.throw.key");
    if (!key) throw new Error("not signed in (use button 1 or 2 first)");
    dropbox = makeThrow(key).dropbox;
    log("API test uses the THROWAWAY app");
  }
  const list = await dropbox.list();
  log(`list ok: ${list.length} snippet files`);
  if (list[0]) {
    const sn = await dropbox.read(list[0].id);
    log(`download ok: "${sn.name}" (${sn.content.length} chars, type ${sn.type})`);
  }
  const r = await dropbox.write({ id: "spike-test", name: "x", content: "x", tags: [], type: "text", created: 1, modified: 1 });
  log(`upload ok: server_modified ${new Date(r.fileModified).toISOString()}`);
  await dropbox.remove("spike-test");
  log("delete ok");
});

// 4. clipboard
$("copyHtml").onclick = run(async () => {
  const res = await copyHtml('<b>bold</b> and <a href="https://example.com">a link</a>', { plain: "bold and a link (https://example.com)" });
  log(`copy HTML+plain: ${res}`);
});
$("copyPlain").onclick = run(async () => log(`copy plain: ${(await copyRaw("plain text only")) ? "ok" : "failed"}`));

// 5. storage
$("persist").onclick = run(async () => {
  log(`persisted before: ${await navigator.storage.persisted()}`);
  log(`persist(): ${await navigator.storage.persist()}`);
  const e = await navigator.storage.estimate();
  log(`usage ${e.usage} / quota ${e.quota}`);
});

// 6. editing
// Keep focus and selection in the editor when a toolbar button is tapped.
for (const id of ["bold", "list"]) for (const ev of ["pointerdown", "mousedown"]) $(id).addEventListener(ev, (e) => e.preventDefault());
$("bold").onclick = () => { document.execCommand("bold"); log(`bold: focus in editor ${document.activeElement === $("edit")}`); };
$("list").onclick = () => { document.execCommand("insertUnorderedList"); log(`list: focus in editor ${document.activeElement === $("edit")}`); };

// Wipe: revoke the real-app token and remove everything the spike stored.
$("wipe").onclick = run(async () => {
  await realAuth.revoke();
  const tk = localStorage.getItem("spike.throw.key");
  if (tk) await makeThrow(tk).auth.revoke();
  for (const k of Object.keys(localStorage)) if (k.startsWith("spike.")) localStorage.removeItem(k);
  log("wiped: token revoked, spike.* storage cleared");
});

// Installability: manifest + service worker.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").then(
    () => log("service worker registered"),
    (e) => log(`service worker FAILED: ${e?.message}`),
  );
}
window.addEventListener("beforeinstallprompt", () => log("installable (beforeinstallprompt fired)"));
