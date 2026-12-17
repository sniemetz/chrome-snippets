# Mobile PWA Milestone 2 (create, edit, delete) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Android web app creates, edits and deletes text, Markdown and HTML snippets, edits tags, manages tags, and syncs two-way with the extension through Dropbox.

**Architecture:** The PWA runs the extension's own `createStore` and `runSync` on its IndexedDB key/value area, so validation, tag rules, conflict handling and the mass-change guard are shared code. A small `syncer` wraps `runSync` in a lock. New screens (editor, tag manager) are built around the extension's pure editor modules and shared toolbars. Milestone 1's snippet table and `refreshRead` are removed.

**Tech Stack:** Plain ES modules, IndexedDB (`fake-indexeddb` in tests), `navigator.locks`, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-18-mobile-pwa-write-design.md` (read it first; it builds on `2026-12-17-mobile-pwa-design.md`). Milestone 1 plan: `2026-12-17-mobile-pwa.md`.

## Global Constraints

- Dropbox app key `c3406m2riokk0lp`; redirect URI `https://sniemetz.github.io/chrome-snippets/` (already registered); no other Pages sites on `sniemetz.github.io`.
- Snippet files in Dropbox stay exactly as the extension writes them (`parseSnippetFile` / `createDropbox.write`); never change that format.
- Snippet text reaches the page only via `textContent` / `value` / `append(string)`; no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, `srcdoc`, `DOMParser` in `pwa/` (guard test). Shared modules in `pwa/lib` (symlink to `extension/lib`) are outside the guard.
- Rich snippets are view-only in this milestone: no Edit, not creatable, not a conversion target; sync never alters their content.
- Type picker offers Plain text (`text`), HTML (`html`), Markdown (`md`) only.
- Names unique case-insensitively and content required (store rules); tags normalized (`normalizeTags`).
- Existing snippets open read-only with an **Edit** button; new snippets open in the editor; Save only when changed and content not empty; Delete is two-step; unsaved changes ask before discarding.
- Push to Dropbox right after a save or delete when online; otherwise at the next open or Refresh. Conflicts resolve as in the extension; the mass-change guard asks (Dropbox version / this device).
- All UI strings in `pwa/js/strings.js`; every key must be used (guard test). English text for toolbar and notice keys is copied from `extension/_locales/en/messages.json`.
- No Claude attribution lines in commits; add files by name, never `git add -A` at repo level.
- Work on branch `pwa-m2`. Merge to master (which deploys) only at the two gates named below. Before the second gate Sven must have the Dropbox folder backup (done 2026-12-18).

## Review Focus

1. Phone and extension edit the same snippet, or one deletes what the other edits: both sides converge, newer edit wins, nothing else is lost. (Task 2)
2. A snippet is deleted elsewhere while open in the phone editor: notice shown, Save re-creates it, nothing is lost silently. (Task 5)
3. Duplicate name (any letter case) or empty content on save: inline error, nothing written, form kept. (Task 5)
4. A rich snippet round-trips byte-for-byte through the phone's sync and cannot be edited. (Tasks 2, 5)
5. Offline or revoked token right after a save: the edit stays local and is pushed by the next successful run; no data loss, the reauth banner appears. (Tasks 2, 4)

## File Structure

- Create: `pwa/js/data.js` (store + wipe helpers), `pwa/js/sync.js` (syncer), `pwa/js/editor-state.js` (pure editor model), `pwa/js/editor.js` (editor DOM), `pwa/js/tags-screen.js` (tag manager DOM), `pwa/js/tags-model.js` (pure), `pwa/js/status.js` (pure sync status text).
- Modify: `pwa/js/idb.js` (v2), `pwa/js/session.js`, `pwa/js/view.js`, `pwa/app.js`, `pwa/index.html`, `pwa/style.css`, `pwa/js/strings.js`, `scripts/build-pwa.js` (SHARED), tests.
- Delete: `pwa/js/refresh.js`, `test/pwa-refresh.test.js`, `createSnippetDb` and its tests.

---

### Task 1: Shared modules and the data layer

**Files:**
- Modify: `scripts/build-pwa.js` (`SHARED`)
- Create: `pwa/js/data.js`, `test/pwa-data.test.js`

**Interfaces:**
- Consumes: `createArea` (idb.js), `createStore` (`../lib/store.js`).
- Produces:
  - `SHARED` additionally contains `store.js sync-engine.js sync-plan.js name-clash.js sync-state.js dirty.js editor-ui.js editor-sync.js type-convert.js md-edit.js html-edit.js syntax-toolbar.js md-toolbar.js html-toolbar.js` plus whatever the import-closure test (existing) demands.
  - `createData(area): { store, wipeCache(): Promise<void>, clearAll(): Promise<void> }`. `store = createStore(area)`; `wipeCache` removes keys `meta`, every key starting `c:`, `sync`, `synced`; `clearAll` removes every key in the area.

- [ ] **Step 1: Write failing tests** `test/pwa-data.test.js` (IndexedDB area via `fake-indexeddb`): store add/get/listMeta/search round-trip on the area; `wipeCache` removes `meta`, `c:<id>`, `sync`, `synced` but keeps `dropboxAuth` and `account`; `clearAll` leaves the area empty; two concurrent `store.add` calls with different names both persist (lock).
- [ ] **Step 2: Run** `npm test -- test/pwa-data.test.js`. Expected FAIL.
- [ ] **Step 3: Implement** `data.js`; extend `SHARED` until `test/pwa-build.test.js` (import closure and allowlist) passes.
- [ ] **Step 4: Run** `npm test`. Expected all pass. **Step 5: Commit.**

### Task 2: Syncer and two-device engine tests

**Files:**
- Create: `pwa/js/sync.js`, `test/pwa-sync.test.js`

**Interfaces:**
- Consumes: `runSync`, `createSyncState(area)` (`../lib/sync-state.js`), `createData`, `createSession().folder`.
- Produces: `createSyncer({ store, folder, area, locks = globalThis.navigator?.locks, now = Date.now }): { run({ resolve? } = {}): Promise<{ status, counts, summary }>, state(): Promise<SyncState>, markLinked({ id, name }): Promise<void> }`.
  - `markLinked` sets `{ linked: true, backend: "dropbox", account: name, accountId: id }` in the sync state.
  - `run` serialises on lock `"snippet-sync"`; a call made while another run is only queued (not started) shares that queued run; `firstLink = (await state.get()).lastSync === null`; it calls `runSync({ store, folder, state, now, resolve, firstLink })` and returns its result.

- [ ] **Step 1: Write failing tests** `test/pwa-sync.test.js` with two stores syncing through one `fakeDropbox` ("ext" = `createStore(memArea())`, "phone" = `createData(createArea(fake IDB)).store`; each with its own `createSyncState` area): 
  - create on phone, run both → present on ext, identical `name/content/tags/type`; and the reverse;
  - same snippet edited on both: the later `modified` wins on both after two runs (Review Focus 1); edited on one, deleted on the other: deletion vs edit follows `planSync` (assert both stores end identical);
  - delete on phone propagates: file removed in Dropbox and gone on ext;
  - name clash between a phone-created and an ext-created snippet resolves by `decideClash` (one renamed `Name (2)`), both stores identical;
  - mass-change guard: wipe phone store but keep `synced` history → `run()` returns `status: "needs-decision"`, then `run({ resolve: "folder" })` restores the files; `resolve: "local"` removes them from Dropbox;
  - offline: `fakeDropbox.failNext("network")` twice during a run after a local edit → status `error` or `paused` as the engine reports, local edit still present, next run pushes it (Review Focus 5); revoked token (`DropboxAuthError`) → `paused` / `SIGNIN_NEEDED`;
  - a `rich` snippet with markup and unicode created on ext arrives on phone and returns to Dropbox byte-identical after a phone-side tag edit (Review Focus 4);
  - two `run()` calls issued together execute once (count `list_folder` requests).
- [ ] **Step 2: Run**; expected FAIL.
- [ ] **Step 3: Implement** `createSyncer` per the interface (a fake `locks` with `request(name, fn)` is injectable; default to a chained-promise mutex when `navigator.locks` is missing).
- [ ] **Step 4: Run** `npm test`; all pass. **Step 5: Commit.**

### Task 3: Switch the app to the store and the syncer (read-only parity)

**Files:**
- Modify: `pwa/js/idb.js`, `pwa/js/session.js`, `pwa/js/view.js`, `pwa/app.js`, `test/pwa-idb.test.js`, `test/pwa-session.test.js`, `test/pwa-view.test.js`
- Delete: `pwa/js/refresh.js`, `test/pwa-refresh.test.js`

**Interfaces:**
- Produces:
  - `openDb(factory, name)` upgrades to version 2: deletes object store `snippets` and key `synced` from `kv`; `createSnippetDb` is removed.
  - `createSession({ fetch, area, appKey, redirectUri, wipeCache, clearAll })` (replaces `db`): the different-account wipe, the `sessionUnverified` wipe and the fail-closed path call `wipeCache()`; `signOut()` revokes then `clearAll()`.
  - `view.js`: `listItems(metas, query/tag handled by store)` is replaced by `itemsFromMeta(metas: Meta[]): Array<{ id, name, preview, tags, type }>` (preview comes from meta); `detailText(snippet)` unchanged.
  - App: list from `store.listMeta()`, search via `store.search({ query, tag })` (debounced 150 ms, ignore out-of-order results), detail via `store.get(id)`, tags via `allTags(metas)`; on open (when online) and on Refresh run `syncer.run()`; after a sign-in call `syncer.markLinked(acct)`; at boot with status `ok` and not linked, call `markLinked` from the stored `account`.

- [ ] **Step 1: Write failing tests:** idb v2 upgrade (create a v1 database with a `snippets` store, a `synced` key and a `dropboxAuth` key using the old schema code inlined in the test, reopen: `snippets` store gone, `synced` gone, `dropboxAuth` kept); session tests updated to the new options (wipe on different account, interrupted sign-in, fail closed, sign-out empties the area); `itemsFromMeta` keeps meta fields and returns previews unchanged.
- [ ] **Step 2: Run**; expected FAIL.
- [ ] **Step 3: Implement** the interfaces above; port `app.js` (list, search, tags, detail, refresh button, banners) to the store and syncer; delete `refresh.js` and its test.
- [ ] **Step 4: Run** `npm test`; all pass; build `node scripts/build-pwa.js` and smoke-test locally with seeded `meta`/`c:` keys as in milestone 1 (list, search, detail, tag filter, no console errors).
- [ ] **Step 5: Commit.**

### Task 4: Sync status, guard dialog, triggers (gate 1)

**Files:**
- Create: `pwa/js/status.js`, `test/pwa-status.test.js`
- Modify: `pwa/app.js`, `pwa/index.html`, `pwa/style.css`, `pwa/js/strings.js`

**Interfaces:**
- Produces: `syncStatus(state: SyncState, { online: boolean, now: number }): { kind: "synced" | "syncing" | "offline" | "reauth" | "error" | "decision" | "never", text: string, detail?: object }` (strings through `t`); the guard dialog shows `state.decision.{conflicts, threshold, reason}` with buttons Dropbox version (`syncer.run({ resolve: "folder" })`) and This device (`resolve: "local"`); triggers: app open, Refresh, `online` event.

- [ ] **Step 1: Write failing tests** for `syncStatus` (each `kind`, including `reauth` for `status: "paused"` with `code: "SIGNIN_NEEDED"` and `decision` for `needs-decision`; "synced N min ago" uses `lastSync`).
- [ ] **Step 2: Run**; FAIL. **Step 3: Implement** `status.js`, the header status line, the dialog (reason texts for `folder-empty`, `local-empty`, `count`), the `online` listener, and show skipped-file counts as a small note.
- [ ] **Step 4: Run** `npm test`; all pass. Local smoke test as in Task 3.
- [ ] **Step 5: Commit. Gate 1:** merge `pwa-m2` to master and push (read-only behaviour on the new engine). Sven checks on the phone: install updates, list rebuilds after one pull, search, copy, Refresh after an extension edit.

### Task 5: Editor model

**Files:**
- Create: `pwa/js/editor-state.js`, `test/pwa-editor-state.test.js`
- Modify: `pwa/js/strings.js` (notice and error strings)

**Interfaces:**
- Consumes: `store` (`add`, `update`, `remove`, `get`), `StoreError` (`../lib/store.js`), `convertContent`, `switchNotice`, `formDirty`, `classifyExternalChange`, `normalizeTags`.
- Produces: `createEditor({ store, snippet = null, t }): Editor` where `snippet` is a full snippet (existing) or `null` (new):
  - `mode`: `"view" | "edit" | "new"`; `canEdit`: `false` for `type === "rich"`; `types`: `["text", "html", "md"]`.
  - `form: { name, content, type, tags }`, `setName/setContent/setTags/setType(to): { notice: string | null }` (uses `convertContent` + `switchNotice`), `startEdit()`, `cancel(): "closed" | "needs-confirm"` (confirm needed when `formDirty`), `dirty()`, `saveDisabled()` (empty content, or not dirty and not deleted externally), `save(): Promise<{ ok: true, snippet } | { ok: false, code: "NAME_REQUIRED" | "CONTENT_REQUIRED" | "DUPLICATE_NAME" | "NOT_FOUND" }>`, `remove(): Promise<void>` (two-step is the UI's job), `externalChange(currentMeta | undefined): "none" | "refresh" | "notice-changed" | "notice-deleted"` and, after `notice-deleted`, `save()` re-creates the snippet with a new id? **No: it re-adds with the same id via `store.upsertMany`** so other devices converge. `upsertMany` does not validate, so this path must itself apply the name rules (non-empty, unique case-insensitively against `listMeta()`) and the content rule, returning the same error codes.

- [ ] **Step 1: Write failing tests** with `createStore(memArea())`: new snippet saves; duplicate name differing only in case → `DUPLICATE_NAME`, store unchanged, form kept (Review Focus 3); empty content → `CONTENT_REQUIRED`; type switch text→md keeps content and returns no notice, md→html renders once and returns the notice; `canEdit` false for rich and `startEdit()` throws or no-ops (Review Focus 4); `cancel()` on a dirty form → `needs-confirm`; `externalChange` mapping; deleted elsewhere → `notice-deleted`, `saveDisabled()` false, `save()` stores it again (Review Focus 2).
- [ ] **Step 2: Run**; FAIL. **Step 3: Implement.** **Step 4: Run** `npm test`; pass. **Step 5: Commit.**

### Task 6: Editor screen

**Files:**
- Create: `pwa/js/editor.js`
- Modify: `pwa/app.js`, `pwa/index.html`, `pwa/style.css`, `pwa/js/strings.js`, `test/pwa-guards.test.js` (only if a new file needs scanning, it already scans `pwa/**`)

**Interfaces:**
- Consumes: `createEditor` (Task 5), `createMdToolbar` / `createHtmlToolbar(host, textarea, { onInput, t, doc })`, `suggestTags`, `allTags`, `syncer.run()`.
- Produces: `mountEditor(root, { editor, tags, onClose, onSaved, t, doc = document })` building the full-screen editor (name input, type select, toolbar host, textarea, tag chips with an input and suggestion list, Cancel / Save, Delete with a two-step arm, discard confirmation, inline error text, external-change notice). Detail screen gets **Edit** (disabled with a note for rich) and the list gets **+ New**. After Save/Delete: refresh the list, then `syncer.run()` and update the status line. On a tablet the editor mounts in the right-hand pane; on a phone it covers the screen with browser Back mapped to Cancel.

- [ ] **Step 1: Write failing tests** for the pure helpers this task adds (chip add/remove and suggestion selection logic extracted into `editor-state.js` or a small `tags-input.js`), run to see them fail, then implement.
- [ ] **Step 2: Implement the DOM.** Strings for `md*`, `html*` toolbar keys and notices copied from `extension/_locales/en/messages.json`. Toolbar buttons must keep focus in the textarea on Android: add a `pointerdown` default-prevented handler on the toolbar host in addition to the shared `mousedown` one (do not edit the shared module in this task; wrap in `editor.js`).
- [ ] **Step 3: Run** `npm test`; all pass (guard test covers the new files).
- [ ] **Step 4: Manual check locally** (desktop Chrome, seeded data): create text/md/html snippets, edit, type switch notices, duplicate-name error, empty-content error, discard prompt, delete two-step, rich snippet Edit disabled, back-button behaviour; no console errors.
- [ ] **Step 5: Commit.**

### Task 7: Manage tags (gate 2)

**Files:**
- Create: `pwa/js/tags-model.js`, `pwa/js/tags-screen.js`, `test/pwa-tags-model.test.js`
- Modify: `pwa/app.js`, `pwa/index.html`, `pwa/style.css`, `pwa/js/strings.js`

**Interfaces:**
- Produces: `tagRows(metas): Array<{ tag, count }>` (= `tagCounts`, sorted case-insensitively); `mountTags(root, { store, onChanged, t })` with rename (merge into an existing tag differing only by case follows `store.renameTag`) and delete (confirm), each followed by `syncer.run()` and a list refresh.

- [ ] **Step 1: Write failing tests** for `tagRows` and for rename/delete through `createStore(memArea())` (renamed snippets get a newer `modified`; merging `Work` into `work` keeps one tag). **Step 2: Run**; FAIL. **Step 3: Implement** model and screen; header menu entry **Manage tags**.
- [ ] **Step 4: Run** `npm test`; all pass. **Step 5: Commit.**
- [ ] **Step 6: Gate 2:** merge `pwa-m2` to master and push. Sven runs the phone acceptance below (backup already made).

### Task 8: Docs and acceptance

**Files:**
- Modify: `docs/spec.md` (row 23), `README.md` (Android section: add, edit, delete, manage tags, backup advice), `docs/privacy-policy.md` (the app now writes to the user's Dropbox folder; last-updated date)

- [ ] **Step 1:** update the three docs (terse, existing style; keep the PWA link line in the README unchanged).
- [ ] **Step 2: Commit and push.**
- [ ] **Step 3 (Sven, phone):** create a snippet of each type and see it in the extension after its sync; edit one on the phone and one in the extension and refresh both; type switch with the notice; duplicate-name and empty-content errors; delete (and see it gone in the extension); offline edit then reconnect; Manage tags rename and delete reflected in the extension; a rich snippet shows Edit disabled and is unchanged after the phone syncs; the guard dialog is not shown in normal use.
- [ ] **Step 4:** record the result; milestone 2 is done. Next: milestone 3 plan (rich editor) and the extension version bump decision.

---

## Milestone 3 (outline, own plan later)

Rich editor on Android (contenteditable + toolbar from `rich-editor.js`, sanitize on save), a controlled exception to the HTML-sink guard for that one module, creation of rich snippets, conversions to and from rich, read-only formatted view built from `parseRich` without `innerHTML`.

## Self-review notes

- Spec coverage: create/edit/delete, type switching, tags, Manage tags (Tasks 5-7); sync triggers, status, guard (2, 4); storage migration and wipes (1, 3); rich view-only (5, 6); toolbar focus on Android (6); two-device tests (2); backup and docs (8). Rehearsal on a copy of the real folder is optional per the spec and not planned; Sven's backup covers the first run.
- Task 5 resolves a spec gap: when a snippet was deleted elsewhere while editing, Save re-adds it with its original id (via `store.upsertMany`) so other devices converge instead of seeing an unrelated new snippet.
- `Snippet` = `{ id, name, content, tags, type, created, modified }`; `Meta` = `{ id, name, tags, type, preview, created, modified }`.
