# Mobile PWA Implementation Plan (spike + milestone 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An installable Android PWA that signs in to the extension's Dropbox app folder, caches snippets in IndexedDB, searches them, and copies them (spike first, then milestone 1 = read/search/copy).

**Architecture:** Static site on GitHub Pages. `pwa/lib` is a symlink to `extension/lib`, so the PWA, the node tests and the extension use one copy of the shared modules; `scripts/build-pwa.js` copies (dereferenced, allowlisted) the site into `dist-pwa/`, and a GitHub Actions workflow deploys it. Dropbox access reuses `createDropbox` / `createDropboxAuth` with an IndexedDB-backed `area` (get/set/remove, same shape as `chrome.storage`).

**Tech Stack:** Plain ES modules, IndexedDB, service worker, `node --test`; new dev dependency `fake-indexeddb` (my call: node has no IndexedDB).

**Spec:** `docs/superpowers/specs/2026-12-17-mobile-pwa-design.md`

**Scope of this plan:** Spike + milestone 1 in detail. Milestones 2 (write path, text/md/html editors, tags, delete) and 3 (rich editor) are outlined at the end and get their own plan after the spike results and milestone 1 sign-off, because the spike decides sign-in flow, clipboard behaviour and rich-editing feasibility. This is a deliberate deviation from "whole plan"; say so if you want it all now.

## Global Constraints

- Dropbox app key `c3406m2riokk0lp`; scopes `files.content.read`, `files.content.write`, `files.metadata.read`, `account_info.read`; the app is an App-folder app.
- Do not register a redirect URI on the live Dropbox app until the spike result is recorded and Sven agrees; the spike uses a **throwaway** Dropbox app for the redirect test. The extension sends no `redirect_uri` and must keep working (`npm test` stays green).
- No other GitHub Pages sites on the `sniemetz.github.io` origin.
- Snippet content reaches the DOM only via `textContent` / `value`. No `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` anywhere in `pwa/` (a test enforces it).
- Skip files that fail `parseSnippetFile`, silently.
- Copy: **Copy** = `flavours(type, content)` html + plain via `copyHtml` (plain only via `copyRaw` when `html` is null); **Copy as text** = `flavours(...).plain` via `copyRaw`.
- Tap on a list row opens the detail view; a separate accent-coloured `⧉` button at the right of the row copies (Copy mode) and shows a "Copied" toast. (Swapped 2026-12-24; originally row = copy, `›` = details.)
- Request `navigator.storage.persist()`. Dark mode via `prefers-color-scheme`. No i18n; all UI strings in one object (`pwa/js/strings.js`).
- No Claude attribution lines in commits (user memory rule). Add files by name, never `git add -A`.

## Review Focus

1. A folder file that is not valid (bad JSON, `version: 2`, `id` differing from the file name): skipped, others still load, no crash. (Task 6)
2. Offline or Dropbox error during refresh: cached snippets stay readable and the error is shown, nothing is dropped. (Task 6)
3. Refresh token revoked (`invalid_grant`): app shows "sign in again", cache stays readable. (Task 7)
4. A snippet containing `<script>` / `<img onerror>` in html, md or rich content never reaches a DOM sink. (Task 9 guard test)
5. First load of a large folder (2000+ files): downloads run with a bounded concurrency, and a 429 does not abort the run. (Task 6)

## File Structure

- `pwa/lib` — symlink to `../extension/lib` (shared modules, never edited from here).
- `pwa/index.html`, `pwa/style.css`, `pwa/manifest.webmanifest`, `pwa/sw.js`, `pwa/icons/`.
- `pwa/js/idb.js` — IndexedDB helpers: `openDb`, `createArea`, `createSnippetDb`.
- `pwa/js/refresh.js` — read-side refresh.
- `pwa/js/copy.js` — copy modes.
- `pwa/js/session.js` — sign-in/out, account, status.
- `pwa/js/view.js` — pure list/search view-model.
- `pwa/js/strings.js`, `pwa/app.js` — UI wiring.
- `pwa/spike/` — throwaway spike page (removed in Task 10).
- `scripts/build-pwa.js` — assembles `dist-pwa/`; `.github/workflows/pages.yml` — deploys it.
- `test/pwa-*.test.js` — tests; `docs/superpowers/specs/2026-12-17-mobile-pwa-spike-results.md` — spike record.

---

### Task 1: Site assembly and Pages deploy

**Files:**
- Create: `pwa/lib` (symlink), `pwa/index.html` (placeholder "Snippets"), `scripts/build-pwa.js`, `.github/workflows/pages.yml`, `test/pwa-build.test.js`
- Modify: `.gitignore` (add `dist-pwa/`)

**Interfaces:**
- Produces: `buildPwa({ root, outDir }): Promise<{ files: string[] }>` exported from `scripts/build-pwa.js` (also runnable as `node scripts/build-pwa.js` writing `dist-pwa/`); constant `SHARED` (array of `extension/lib` file names the site may contain). `files` are paths relative to `outDir`, with `lib/<name>` for shared modules.

- [ ] **Step 1: Write failing tests** in `test/pwa-build.test.js`: (a) `buildPwa` into a temp dir yields `index.html` and every `SHARED` entry under `lib/`, as real files (not symlinks); (b) every relative import specifier (`./x.js`) found in the built `lib/*.js` and `pwa/**/*.js` resolves to a file in the output (import-closure check); (c) no file from `extension/` outside `SHARED` (e.g. `overlay.js`) is present.
- [ ] **Step 2: Run** `npm test -- test/pwa-build.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `buildPwa`.** `SHARED` is the import closure of the PWA modules listed in Tasks 5-9: `dropbox.js dropbox-auth.js dropbox-pending.js snippet-file.js snippet-type.js tags.js filter.js plain-text.js plain.js sanitize.js entities.js flavours.js markdown.js vendor/markdown.js clipboard.js` (adjust until test (b) passes). Copy `pwa/` (skipping the `lib` symlink) plus `SHARED` into `outDir/lib`. The `sw.js` precache list is added in Task 8, not here.
- [ ] **Step 4: Create `pwa/lib` symlink** (`ln -s ../extension/lib pwa/lib`), placeholder `index.html`, and `pages.yml` (checkout, `node scripts/build-pwa.js`, `actions/upload-pages-artifact` from `dist-pwa`, `actions/deploy-pages`; trigger on push to master touching `pwa/**`, `extension/lib/**`, `scripts/build-pwa.js`, and manual dispatch).
- [ ] **Step 5: Run** `npm test`. Expected: all pass (extension tests unaffected).
- [ ] **Step 6: Commit** the named files.
- [ ] **Step 7 (Sven):** in the repo settings enable Pages with source "GitHub Actions"; push; open `https://sniemetz.github.io/<repo>/` and confirm the placeholder loads. Record the final URL in the spike results file header.

### Task 2: Spike page

**Files:**
- Create: `pwa/spike/index.html`, `pwa/spike/spike.js` (throwaway, no tests)

**Interfaces:**
- Consumes: `createDropboxAuth`, `createDropbox`, `makePkce`, `buildAuthUrl` from `../lib/…`.
- Produces: a page whose buttons each append a timestamped line to an on-screen log (large font, selectable): 1. **Sign in (code-paste, real app)** + code field + Connect; 2. **Sign in (redirect)** with an app-key field (throwaway app) that builds the authorize URL with `redirect_uri` = the spike page URL, and on load with `?code=` exchanges it (token request includes the same `redirect_uri`), logging `display-mode: standalone` or `browser` and `localStorage` presence of the verifier; 3. **List / download first file / upload `spike-test.json` / delete it** (CORS check, each result logged with status); 4. **Copy HTML+plain**, **Copy plain only** (fixed sample: bold text + link) ; 5. **persist()** result and `navigator.storage.estimate()`; 6. a contenteditable box with Bold / List buttons (`document.execCommand`) to judge editing and keyboard behaviour.
- Tokens for the spike use a `localStorage`-backed area (get/set/remove).

- [ ] **Step 1: Implement the page** per the Produces block. The upload test must write `/spike-test.json` (does not match the snippet file-name pattern, so the extension ignores it) and delete it again in the same button.
- [ ] **Step 2: Run** `node scripts/build-pwa.js` and serve `dist-pwa/` locally (`python3 -m http.server -d dist-pwa 8080`); open `/spike/` in desktop Chrome; confirm the page renders and buttons log without exceptions (sign-in will not complete locally).
- [ ] **Step 3: Commit** the two files; push so Pages deploys it.

### Task 3: Run the spike (Sven, on the Android phone)

**Files:**
- Create: `docs/superpowers/specs/2026-12-17-mobile-pwa-spike-results.md`

- [ ] **Step 1 (Sven):** create a throwaway Dropbox app (Scoped access, App folder, scopes as in Global Constraints, PKCE on), add redirect URI `https://sniemetz.github.io/<repo>/spike/` to it; give me its key.
- [ ] **Step 2 (Sven):** on the phone open the spike URL in Chrome; run buttons 1-6, once in a normal tab and once after "Add to Home Screen" (installed). For button 2 note: does Dropbox's redirect come back into the installed app or into a Chrome tab; is the verifier still present.
- [ ] **Step 3 (Sven):** paste the on-screen logs and the paste results (which Android apps received HTML formatting vs plain) to me; I record them in the results file with a one-line verdict each for: redirect landing, CORS (list/download/upload/delete), clipboard HTML+plain, persist(), contenteditable usability.
- [ ] **Step 4: Decision gate.** Sven picks sign-in flow (redirect vs code-paste) and confirms clipboard approach; if redirect is chosen, a separate approval is needed before touching the live Dropbox app. Commit the results file.

### Task 4: Auth: optional redirect URI (only if redirect flow chosen)

**Files:**
- Modify: `extension/lib/dropbox-auth.js`, `test/dropbox-auth.test.js`

**Interfaces:**
- Produces: `buildAuthUrl({ appKey, challenge, redirectUri? })` adds `redirect_uri` only when given; `signIn(code, verifier, redirectUri?)` adds `redirect_uri` to the token request only when given.

- [ ] **Step 1: Write failing tests:** URL and token body contain `redirect_uri` when passed; both are byte-identical to today's output when omitted (assert the exact existing strings).
- [ ] **Step 2: Run** `npm test -- test/dropbox-auth.test.js`; expected FAIL.
- [ ] **Step 3: Implement** the optional parameter in both functions.
- [ ] **Step 4: Run** `npm test`; expected all pass.
- [ ] **Step 5 (Sven, live app):** only after approval: add the Pages URL as a redirect URI in the real Dropbox app, then re-test the extension's code-paste sign-in on a fresh profile. If it breaks, remove the URI and fall back to code-paste for the PWA. Record the outcome in the results file. Commit.

### Task 5: IndexedDB layer

**Files:**
- Create: `pwa/js/idb.js`, `test/pwa-idb.test.js`
- Modify: `package.json` (devDependency `fake-indexeddb`)

**Interfaces:**
- Produces:
  - `openDb(factory = indexedDB, name = "snippets-pwa"): Promise<IDBDatabase>` (stores: `kv` keyPath-less key/value, `snippets` keyPath `id`).
  - `createArea(db): { get(keys?), set(obj), remove(keys) }` — same semantics as `test/helpers/mem-area.js` (structured clone; `get(null)` returns all).
  - `createSnippetDb(db): { all(): Promise<Snippet[]>, putMany(snippets: Snippet[]): Promise<void>, removeMany(ids: string[]): Promise<void>, clear(): Promise<void> }`.
  - Synced records go through the area under key `"synced"`: `{ [id]: { modified, fileModified } }` (the shape `planSync` uses, so milestone 2 can adopt it unchanged).

- [ ] **Step 1: Write failing tests** with `fake-indexeddb/auto`: area round-trip equals `memArea` behaviour (set/get/remove/get(null)); `putMany` then `all` returns the snippets; `removeMany` and `clear`; `putMany` overwrites by id.
- [ ] **Step 2: Run** `npm install -D fake-indexeddb && npm test -- test/pwa-idb.test.js`; expected FAIL.
- [ ] **Step 3: Implement** `idb.js` (promisified requests; one transaction per call).
- [ ] **Step 4: Run** the test file; expected PASS.
- [ ] **Step 5: Commit** `pwa/js/idb.js test/pwa-idb.test.js package.json package-lock.json`.

### Task 6: Read-side refresh

**Files:**
- Create: `pwa/js/refresh.js`, `test/pwa-refresh.test.js`

**Interfaces:**
- Consumes: folder `{ list(): [{id, fileModified, size}], read(id): Snippet }` (`createDropbox`), snippet db and `area` from Task 5, `FolderReadError`.
- Produces: `refreshRead({ folder, db, area, concurrency = 6 }): Promise<{ added, updated, removed, skipped }>` — lists the folder; reads files whose `fileModified` differs from `synced[id].fileModified` (or are missing); `putMany`; removes cached ids absent from the listing; updates `synced` entries `{ modified: snippet.modified, fileModified }`; a file whose `read` throws `FolderReadError` counts as `skipped` (and is not cached); any other error (network, auth) rejects **before** anything is removed, leaving cache and `synced` untouched.

- [ ] **Step 1: Write failing tests** (use `test/helpers/fake-dropbox.js` + `createDropbox` + `memArea`; db may be an in-memory fake of the Task 5 interface):
  - first refresh of 3 files → `added: 3`, cache holds 3, `synced` set;
  - unchanged second refresh → no `read` calls (count requests to `/files/download`);
  - one file edited → `updated: 1`; one deleted on Dropbox → `removed: 1`;
  - a bad-JSON file, a `version: 2` file and an id/name mismatch → `skipped: 3`, the valid ones still cached (Review Focus 1);
  - `fakeDropbox.failNext("network")` twice during the listing → rejects, cache unchanged (Review Focus 2);
  - 50 files with a recording fetch: max simultaneous downloads ≤ 6; `failNext(429, {"Retry-After": "0"})` mid-run → run still completes (Review Focus 5).
- [ ] **Step 2: Run**; expected FAIL.
- [ ] **Step 3: Implement** with a small worker-pool for downloads; apply db changes only after all reads settled.
- [ ] **Step 4: Run** the test file; expected PASS.
- [ ] **Step 5: Commit.**

### Task 7: Session (sign-in, sign-out, account)

**Files:**
- Create: `pwa/js/session.js`, `test/pwa-session.test.js`

**Interfaces:**
- Consumes: `createDropboxAuth`, `createDropbox`, `makePkce`, `buildAuthUrl`, `createPending` (`dropbox-pending.js`), `area`, `snippet db`.
- Produces: `createSession({ fetch, area, db, appKey, redirectUri? }): { begin(): Promise<string /* authorize URL */>, complete(code: string, state: string): Promise<{ id, name }>, status(): Promise<"signed-out" | "ok" | "reauth">, account(): Promise<{ id, name } | null>, signOut(): Promise<void>, folder }` where `folder` is the `createDropbox` instance. `begin` stores the verifier via `createPending(...).begin(verifier, "link")`; `begin` also creates a random `state` (sent via `buildAuthUrl({ state })`, kept in area key `pwaState`, because `createPending` stores only verifier and mode, and removed after use or on sign-out); `complete(code, state)` rejects when `state` is missing or differs from the stored one, before any token request; then it exchanges the code and stores `{ id, name }` from `folder.account()` under area key `"account"`; `status` returns `"reauth"` when `auth.isInvalid()`; `signOut` calls `auth.revoke()`, then `auth.clear()`, `db.clear()`, and removes `synced`, `account`, pending (sign-out wipes everything, so an account mismatch cannot occur in v1).

- [ ] **Step 1: Write failing tests** with `fakeDropbox`: begin → complete stores tokens and account; `signOut` leaves area and db empty; `invalid_grant` on refresh → `status()` is `"reauth"` and cached snippets still listed (Review Focus 3); `complete` with a wrong code rejects and keeps the pending entry on network error.
- [ ] **Step 2: Run**; expected FAIL.
- [ ] **Step 3: Implement.** The redirect variant (`redirectUri` set) passes it to `buildAuthUrl` and `signIn` (needs Task 4); without it behaviour is code-paste.
- [ ] **Step 4: Run**; expected PASS. **Step 5: Commit.**

### Task 8: Copy modes, view-model, shell and service worker

**Files:**
- Create: `pwa/js/copy.js`, `pwa/js/view.js`, `pwa/manifest.webmanifest`, `pwa/sw.js`, `pwa/icons/` (192, 512, maskable 512 via an extended `scripts/make-icons.js`), `test/pwa-copy.test.js`, `test/pwa-view.test.js`
- Modify: `scripts/build-pwa.js` (inject precache list + content-hash cache name into the built `sw.js`), `test/pwa-build.test.js`

**Interfaces:**
- Produces:
  - `copySnippet(snippet: {type, content}, mode: "copy" | "text", deps?): Promise<"html" | "plain" | "failed">` — `"copy"`: `copyHtml(f.html, {plain: f.plain})` when `f.html != null`, else `copyRaw(f.plain)`; `"text"`: `copyRaw(f.plain)`.
  - `listItems(snippets, { query, tag }): Array<{ id, name, preview, tags, type }>` (uses `filterSnippets`, `previewOf`).
  - `sw.js`: precache of the shell, cache name `snippets-<hash>`, old caches deleted on activate, `skipWaiting` only on a `SKIP_WAITING` message (so the app can show an "update available" prompt).

- [ ] **Step 1: Write failing tests:** per type (`text`, `rich`, `html`, `md`) the clipboard payloads of both modes (fake `clipboard` / `Item`), including fallback to `"plain"` when `Item` is missing and `"failed"` when writes throw; `listItems`: empty query returns all sorted by name, one-char query matches names/tags only, two-char query matches content, tag filter, preview from `plainText` (a rich snippet previews as text, not tags); build test: built `sw.js` lists every shell file and the cache name changes when a file changes.
- [ ] **Step 2: Run**; expected FAIL.
- [ ] **Step 3: Implement** the modules; manifest: `display: standalone`, `start_url` and `scope` relative to the Pages path, name "Snippets", theme/background colours matching `style.css`; icons generated by extending `scripts/make-icons.js` (placeholder style like the extension's).
- [ ] **Step 4: Run** `npm test`; expected PASS.
- [ ] **Step 5: Commit.**

### Task 9: UI

**Files:**
- Create: `pwa/js/strings.js`, `pwa/style.css`, `pwa/app.js`, `test/pwa-guards.test.js`
- Modify: `pwa/index.html`

**Interfaces:**
- Consumes: Tasks 5-8.
- Produces: screens — sign-in (button opens `session.begin()` URL; code field + Connect unless the redirect flow is chosen), list + search + tag filter, detail (name, tags, source via `textContent`, Copy / Copy as text), header (refresh, account name, sign-out), toast, offline/error/"sign in again" banners. Row tap copies (Copy mode) and shows a "Copied" toast; a details control on the row opens detail. Refresh runs on open (when online) and on the refresh button; cached list renders first. Registers `sw.js`, shows an "Update available" action on a waiting worker, calls `navigator.storage.persist()`. At widths ≥ 900px list and detail show side by side (breakpoint is my call).

- [ ] **Step 1: Write the guard test** `test/pwa-guards.test.js`: scans `pwa/**/*.js` and `pwa/index.html` (excluding `pwa/lib` and `pwa/spike`) and fails on `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval(`, `new Function` (Review Focus 4); plus a unit test that every key used via `t("...")` in `app.js` exists in `strings.js`.
- [ ] **Step 2: Run**; expected FAIL until the files exist, then PASS.
- [ ] **Step 3: Implement** the UI. Rows are built with `createElement` + `textContent`; the detail view uses a `<pre>` with `textContent`.
- [ ] **Step 4: Run** `npm test`; expected all pass.
- [ ] **Step 5: Manual check** (local `dist-pwa` server, desktop Chrome with a real sign-in through code-paste): search, tap-copy, details, refresh, sign-out; fix issues found.
- [ ] **Step 6: Commit.**

### Task 10: Clean-up, docs, device acceptance

**Files:**
- Modify/Delete: remove `pwa/spike/`; `docs/spec.md` (new row "Mobile PWA"), `README.md` (Install on Android; setup note about the redirect URI if used), `docs/privacy-policy.md` (token and snippets stored in the browser on the device; no third party besides Dropbox)

- [ ] **Step 1:** remove the spike directory; run `npm test`; expected PASS.
- [ ] **Step 2:** update the three docs (terse, same style as existing rows). The README's Android section must contain the PWA link `https://sniemetz.github.io/chrome-snippets/` as a plain, stable line Sven can reuse in the Web Store description. Also change the README line "Add NO redirect URI" (it now only applies to developers registering their own app for the extension; the shared app has the PWA's redirect URI).
- [ ] **Step 3: Commit; push; wait for the Pages deploy.**
- [ ] **Step 4 (Sven, phone):** install from Chrome; sign in; confirm: first load fills the list, search finds text in content, tap copies and pastes with formatting into a rich target and as plain via Copy as text, airplane mode still lists and copies, refresh picks up a snippet edited in the extension.
- [ ] **Step 5:** record result; milestone 1 done. Decide whether to release M1 alone or continue.

---

## Milestones 2 and 3 (outline; own plan after Task 10)

- **M2 write path:** store adapter so `sync-engine.js` / `store.js` logic runs on IndexedDB (extract a storage interface; extension keeps `chrome.storage`); `runSync` with push, conflict flow (same UI/behaviour as the extension), delete, name clash, mass-change guard, offline edits (dirty tracking), sync state in IDB; text / md / html editors with their toolbars (`md-edit.js`, `html-edit.js` reused), type switching, tags + tag manager, delete with confirm; test the engine against `fakeDropbox` and against a copy of the real folder first. Replaces `refreshRead`.
- **M3 rich editor:** contenteditable + toolbar on Android, sanitize on save, only if the spike's editing result is acceptable.

## Cleanup reminders (spike is live on master)

- Remove `pwa/spike/` and redeploy (Task 10); until then the spike page is public and can hold a real token on a device that used it (use Wipe).
- Delete the throwaway Dropbox app and its redirect URI after the spike.
- Stock `static.yml` was removed on 2026-12-17 (it deployed the whole repo); `pages.yml` is the only Pages workflow.

## Self-review notes

- Spec coverage: M1 items (sign-in, refresh, search, copy modes, tap behaviour, tablet split, persist, SW update prompt, dark mode, account display, sign-out wipe, security rules, docs) map to Tasks 1-10; spike items 1-5 map to Tasks 2-3 (item 5, contenteditable, is button 6). Write-side items are deferred to the M2/M3 outline by design.
- Sync model note: the spec says "block syncing on mismatch"; in M1 sign-out wipes the link and cache, so a mismatch cannot happen; the check arrives with `runSync` in M2.
- `Snippet` = `{ id, name, content, tags, type, created, modified }` as returned by `parseSnippetFile`.
