# Attachments (1.7.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A snippet can carry files stored in Dropbox; add (manager and PWA), download, delete, search by file name.

**Architecture:** The snippet JSON gets an optional `attachments: [{name, id, size}]` manifest; files live in `attachments/<snippetId>/` in the app folder. A pure `lib/attachments.js` orchestrator (shared by extension and PWA through the `pwa/lib` symlink) does all Dropbox work; the UIs only render and call it. The sync engine treats `attachments` as remote-authoritative in conflicts.

**Tech Stack:** Vanilla ES modules, `node --test` (run all: `npm test`; one file: `node --test test/<name>.test.js`), Dropbox HTTP API, `chrome.storage.local` / IndexedDB area.

**Spec:** `docs/superpowers/specs/2026-12-18-attachments-design.md` (decisions D1–D18, D5a) and `2026-12-18-attachments-spike-results.md`.

## Clarifications to the spec (decided while planning; review with the spec)

- **D12:** attachment operations do not touch `synced` in sync state. After our own manifest write, the next sync sees a remote change and pulls the identical record (harmless). Avoids racing the sync engine's end-of-run `synced` write.
- **D11:** "folder first, then JSON" is done as: delete `attachments/<id>/` (online), then remove the snippet from the local store; the next sync deletes the remote JSON as it does today.
- **D9/D10:** popup and manager call the orchestrator directly from the page (no service-worker message). A popup closing between the two delete steps leaves a "file missing" entry (recoverable by design).
- Commits carry no attribution lines (user rule).

## Global Constraints

- Manifest entry shape `{name: string, id: string, size: number}`; key omitted from the JSON when empty (existing files stay byte-identical).
- Attachment add/view/download/delete need online + linked Dropbox (D2); unlinked: list shown, actions disabled, hint "Sign in to Dropbox" (D16).
- Attachment operations never change a snippet's `modified` (D7/D12).
- Upload: single call up to 8 MiB (`8 * 1024 * 1024`), chunked session above, `autorename: true`, manifest stores the name Dropbox returns (D5, D6). No app size cap.
- Download = temporary link opened in a tab; no `downloads` permission, no new host permission (D1).
- Soft snippet size warning 10,000 bytes, no hard cap (D17).
- No `innerHTML`-style DOM writes in `pwa/` (guard test). No English literals in converted extension files: new UI text goes through `t("key")`; every new key exists in all 11 locale files (English placeholder text until the translation task); PWA text goes in `pwa/js/strings.js`.
- Version 1.7.0.

## Review Focus

- Hostile or corrupt manifest names (`../x.json`, `a/b`, empty, control chars, duplicates, non-array): dropped on parse; never used to build a path (Task 1).
- Older extension/PWA versions rewrite snippet JSON without `attachments`, silently dropping the manifest: not fixable in code; release note and update all devices together (Task 10).
- Zero-byte file, a file of exactly 8 MiB and of 8 MiB + 1 byte: upload succeeds, size matches (Task 4).
- Snippet never synced yet, or deleted remotely, when files are added: pushed first / clear error, no crash (Task 5).
- Team Dropbox accounts (no top-level `allocated`) and offline/unlinked states: no false "no space", actions disabled with a hint (Tasks 3, 5, 6).

---

### Task 1: Manifest model, snippet file and store

**Files:**
- Create: `extension/lib/attachments-model.js`, `test/attachments-model.test.js`
- Modify: `extension/lib/snippet-file.js`, `extension/lib/dropbox.js` (`write` body only), `extension/lib/store.js`, `extension/lib/filter.js`, `extension/lib/importExport.js` (only if it drops unknown fields)
- Test: `test/snippet-file.test.js`, `test/store.test.js`, `test/filter.test.js`, `test/dropbox.test.js`, `test/importExport.test.js`

**Interfaces:**
- Produces (`attachments-model.js`):
  - `normalizeAttachments(raw: unknown): Attachment[]` keeps entries with safe `name`, string `id`, finite `size >= 0`; drops the rest and case-insensitive duplicate names; non-array gives `[]`.
  - `isSafeName(name: unknown): boolean` (non-empty, at most 255 chars, no `/`, `\`, control chars; not `.` or `..`).
  - `attachmentPath(snippetId: string, name: string): string` returns `/attachments/<snippetId>/<name>`; throws on unsafe name.
  - `attachmentRows(attachments, { linked: boolean, online: boolean }): {name, sizeText, canOpen, canDelete}[]`; `formatSize(bytes): string` ("0 B", "1.5 KB", "12.3 MB").
- Produces (store/file): snippets carry `attachments: Attachment[]` (always an array in memory); `store.setAttachments(id, attachments): Promise<boolean>` (meta only, `modified` untouched, false when the id is unknown; added to the locked `WRITES`).

- [ ] **Step 1: Failing tests.** `attachments-model.test.js`: `normalizeAttachments([{name:"../x",id:"a",size:1}, {name:"a.pdf",id:"id:1",size:5}, {name:"A.PDF",id:"id:2",size:6}, null, "x"])` equals `[{name:"a.pdf",id:"id:1",size:5}]`; `normalizeAttachments("x")` equals `[]`; `attachmentPath("s1","a b.pdf")` is `/attachments/s1/a b.pdf`; `attachmentPath("s1","a/b")` throws; `attachmentRows` gives `canOpen`/`canDelete` false when `!linked || !online`; `formatSize(1536)` is `"1.5 KB"`. `snippet-file.test.js`: a file with a valid `attachments` parses to it; missing key gives `[]`; hostile entries dropped. `store.test.js`: `add`/`upsertMany` with attachments, `get`/`list`/`listMeta` return them; `update(id, input)` without `attachments` keeps the existing ones; `setAttachments` leaves `modified` unchanged and returns false for an unknown id; `search({query:"passport"})` finds a snippet whose attachment is named `Passport scan.pdf` (also with the content scan skipped, i.e. a 2+ char query matching only the file name). `filter.test.js`: same match in `filterSnippets`. `dropbox.test.js`: `write` of a snippet with attachments puts the key in the uploaded JSON; without, no `attachments` key in the body.
- [ ] **Step 2: Run** `node --test test/attachments-model.test.js test/snippet-file.test.js test/store.test.js test/filter.test.js test/dropbox.test.js`; Expected: new tests FAIL.
- [ ] **Step 3: Implement** the model module, then: `parseSnippetFile` returns `attachments: normalizeAttachments(o.attachments)`; `dropbox.js write` adds `attachments` to the JSON only when non-empty; `store.js` `toMeta` stores `attachments`, `get`/`list` return them (default `[]`), `update` keeps `metas[i].attachments`, `search` adds the file-name match to the name/tag branch, `setAttachments` per the interface; `filter.js filterSnippets` same predicate; `importExport.js` keeps `attachments` through export and import (normalize on import).
- [ ] **Step 4: Run** `npm test`; Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Attachments: manifest model, snippet file and store"`.

### Task 2: Sync conflict rule (D13)

**Files:**
- Modify: `extension/lib/sync-engine.js` (`conflict()`), `test/helpers/sync-fakes.js` only if `sn()` needs a default `attachments: []`
- Test: `test/sync-engine.test.js`

**Interfaces:**
- Consumes: Task 1 (`attachments` on snippets from `folder.read` and `store.get`).

- [ ] **Step 1: Failing tests** (fakeFolder + setup helpers, as the existing conflict tests): (a) local newer than file, local has `attachments: []`, file has one entry: after sync the pushed file keeps the file's entry, content/name/tags are local's; (b) file newer: pulled record carries the file's attachments; (c) identical except `attachments` differ: record is pulled (local gets the file's list) and nothing is pushed; (d) non-conflict push (local changed only) writes local attachments unchanged.
- [ ] **Step 2: Run** `node --test test/sync-engine.test.js`; Expected: (a) and (c) FAIL.
- [ ] **Step 3: Implement** in `conflict(id)`: the "same" comparison ignores `attachments`; when the files are the same except `attachments`, treat as pull; when local wins, `store.upsertMany` is not needed: push `{...local, attachments: file.attachments}` (update the store with those attachments through `store.setAttachments` before `push(id)`).
- [ ] **Step 4: Run** `npm test`; Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Sync: attachments are remote-authoritative in conflicts"`.

### Task 3: Dropbox adapter: link, remove, space, fake endpoints

**Files:**
- Modify: `extension/lib/dropbox.js`, `test/helpers/fake-dropbox.js`
- Test: `test/dropbox.test.js`

**Interfaces:**
- Consumes: `attachmentPath` (Task 1).
- Produces on the adapter returned by `createDropbox`: `attachmentLink(snippetId, name): Promise<string>`; `removeAttachment(snippetId, name): Promise<void>`; `removeAttachments(snippetId): Promise<void>` (whole folder); `spaceUsage(): Promise<{used: number, allocated: number}>` (`allocated` is `Infinity` when the allocation has no number, e.g. team accounts: caller then skips the pre-check); `read(id)` errors carry `notFound: true` for 409 `not_found`. Missing file or folder is success for both remove methods; `attachmentLink` rethrows with `notFound: true`.
- Fake: handles `/files/get_temporary_link`, `/files/delete_v2` on files and folders (folder delete removes everything under it), `/users/get_space_usage` (configurable `d.space = {used, allocated}`), and accepts `/attachments/...` paths in `/files/upload` (keeps the 36-char `<id>.json` rule for root paths only).

- [ ] **Step 1: Failing tests** against the fake: link returns the stored URL and sends the right path; link for a missing file rejects with `notFound`; `removeAttachment` of a missing file resolves; `removeAttachments` deletes the folder's files and resolves again when empty; `spaceUsage` parses `{allocation: {".tag":"individual", allocated: 100}, used: 40}` to `{used: 40, allocated: 100}`; a team shape gives `allocated: Infinity`; `read` of a missing id rejects with `notFound` true.
- [ ] **Step 2: Run** `node --test test/dropbox.test.js`; Expected: FAIL (methods missing).
- [ ] **Step 3: Implement** the four methods and the `notFound` flag; extend the fake.
- [ ] **Step 4: Run** `npm test`; Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Dropbox adapter: attachment link, remove, space usage"`.

### Task 4: Chunked upload

**Files:**
- Modify: `extension/lib/dropbox.js`, `test/helpers/fake-dropbox.js`
- Test: `test/dropbox-upload.test.js` (create)

**Interfaces:**
- Consumes: `attachmentPath` (Task 1), fake from Task 3.
- Produces: `uploadAttachment(snippetId: string, file: Blob & {name: string}, opts?: {onProgress?: (sent: number, total: number) => void, signal?: AbortSignal}): Promise<{name: string, id: string, size: number}>` (returned `name` is the server's, after autorename); constant `ATTACHMENT_CHUNK = 8 * 1024 * 1024` exported. Failure with `insufficient_space` in the body rejects with an error whose `code` is `"NO_SPACE"`. Fake supports `upload_session/start|append_v2|finish` (session state, `incorrect_offset` with `correct_offset`) and `autorename` (`name (1).ext`).

- [ ] **Step 1: Failing tests:** 100-byte file uses one `/files/upload` call; 0-byte file uploads; exactly 8 MiB uses one call; 8 MiB + 1 uses start + finish (last chunk 1 byte); 20 MiB uses start + 1 append + finish, `onProgress` reaches `(20 MiB, 20 MiB)` monotonic; fake server size equals file size; same name twice returns `x (1).txt`; an `incorrect_offset` on append is resynced once from `correct_offset` and succeeds; a second consecutive failure rejects; `insufficient_space` gives `code === "NO_SPACE"`; an aborted signal rejects with `AbortError` before the next chunk.
- [ ] **Step 2: Run** `node --test test/dropbox-upload.test.js`; Expected: FAIL.
- [ ] **Step 3: Implement** with `file.slice` per chunk, `commit: {path, mode: "add", autorename: true, mute: true}`; the existing `call()` provides 429/5xx/network retry per request.
- [ ] **Step 4: Run** `npm test`; Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Dropbox adapter: chunked attachment upload"`.

### Task 5: Orchestrator

**Files:**
- Create: `extension/lib/attachments.js`, `test/attachments.test.js`

**Interfaces:**
- Consumes: Task 1 (`setAttachments`, `normalizeAttachments`), Tasks 3 and 4 (adapter methods), `folder.read/write`.
- Produces: `class AttachmentError extends Error { code: "OFFLINE" | "NOT_LINKED" | "NO_SPACE" | "FILE_MISSING" | "UPLOAD_FAILED" | "SNIPPET_GONE" }` and `createAttachments({ folder, store, isOnline = () => navigator.onLine, isLinked = async () => true })` returning:
  - `add(snippetId, files: File[], hooks?: { onFile?(i: number, phase: "start" | "done" | "failed", info?: object), onProgress?(i: number, sent: number, total: number), signal?: AbortSignal }): Promise<{ added: Attachment[], failed: { name: string, code: string }[] }>`: checks linked/online, calls `spaceUsage` once and rejects `NO_SPACE` (with `{needed, free}` on the error) when the batch total exceeds `allocated - used`; per file: upload, then fresh `folder.read(snippetId)` (on `notFound`: `folder.write(await store.get(snippetId))` first; if the local snippet is gone too, `SNIPPET_GONE`), append the returned entry, `folder.write({...remote, attachments})`, `store.setAttachments`. A failed file is reported in `failed` and the batch continues.
  - `remove(snippetId, name): Promise<void>`: `removeAttachment` first, then manifest rewrite as above (D10). `dropEntry(snippetId, name)`: manifest rewrite only. `link(snippetId, name): Promise<string>`; a `notFound` becomes `FILE_MISSING`.
  - `deleteSnippet(snippetId, opts?: { unlinkedOk?: boolean }): Promise<void>`: with attachments: offline and linked gives `OFFLINE`; not linked gives `NOT_LINKED` unless `unlinkedOk`; otherwise `removeAttachments` then `store.remove`. Without attachments: just `store.remove`.

- [ ] **Step 1: Failing tests** (fake folder object with the adapter methods + real store on `memArea`): add two files adds two entries and the remote JSON was written twice (once per file, D5a), `modified` of the stored snippet unchanged; add with an unsynced snippet writes it first; add for a snippet gone everywhere rejects `SNIPPET_GONE`; space pre-check rejects `NO_SPACE` before any upload; `allocated: Infinity` skips it; first file fails (`UPLOAD_FAILED`), second still added; autorenamed name from the server is what lands in the manifest; offline add rejects `OFFLINE`, unlinked `NOT_LINKED`; remove deletes the file then the entry, and a failing manifest write leaves the entry (file already gone); `link` on a missing file rejects `FILE_MISSING`; `dropEntry` never calls `removeAttachment`; `deleteSnippet` order (`removeAttachments` before `store.remove`), blocked offline, allowed unlinked only with `unlinkedOk`, skips Dropbox when there are no attachments.
- [ ] **Step 2: Run** `node --test test/attachments.test.js`; Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `createAttachments` and `AttachmentError`; serialize `add`/`remove`/`dropEntry` per snippet id with a simple promise chain.
- [ ] **Step 4: Run** `npm test`; Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "Attachments: orchestrator"`.

### Task 6: Extension list, open, delete (popup and manager)

**Files:**
- Create: `extension/popup/attachments-panel.js`
- Modify: `extension/popup/popup.html`, `extension/popup/popup.css`, `extension/popup/popup.js`, all 11 `extension/_locales/*/messages.json`
- Test: `test/popup-markup.test.js`, `test/i18n-guards.test.js` (existing guards must pass); `test/attachments-model.test.js` for `attachmentRows`

**Interfaces:**
- Consumes: `createAttachments`, `attachmentRows` (Tasks 1 and 5), `createDropbox` + `createDropboxAuth` built in the page as `background/sw.js` does (`sw.js:55-56`), `createSyncState` for `linked`.
- Produces: `mountAttachmentsPanel({ host: HTMLElement, api: ReturnType<typeof createAttachments>, t, view: "toolbar" | "window", getState: () => Promise<{linked: boolean, online: boolean}>, showStatus: (text: string, isError?: boolean) => void }): { render(snippet: {id: string, attachments: Attachment[]} | null): Promise<void> }`.

- [ ] **Step 1: Failing tests:** `popup-markup.test.js`: `popup.html` contains an `#attachments` section inside the right pane's `#editor` form below `.contentbox`, with English fallback text on every `data-i18n` element; `attachmentRows` cases for unlinked/offline (extend Task 1's test).
- [ ] **Step 2: Run** `node --test test/popup-markup.test.js test/i18n-guards.test.js`; Expected: FAIL.
- [ ] **Step 3: Implement.** Panel rows: file name (click calls `api.link` then `chrome.tabs.create({url})`), size, a **Delete** pill that becomes **Really?** on click and confirms on the second click (disarms on any other click, as `setDeleteArmed` does in `popup.js:540`). A `FILE_MISSING` shows "File not found" and a **Remove entry** pill (`api.dropEntry`). Unlinked or offline: rows shown, buttons disabled, hint "Sign in to Dropbox" / "Offline". `popup.js` calls `render(snippet)` from `setEditor` and after `reload()`. New keys (en text, same text in the other 10 locales for now): `attachmentsTitle`, `attachmentDelete`, `attachmentReally`, `attachmentFileMissing`, `attachmentRemoveEntry`, `attachmentsSignIn`, `attachmentsOffline`, `attachmentOpenFailed`.
- [ ] **Step 4: Run** `npm test`; Expected: PASS. Manual: load unpacked, open a snippet whose JSON has an `attachments` entry (hand-edit one in Dropbox): row shows, click downloads, Delete/Really? deletes and the entry disappears.
- [ ] **Step 5: Commit** `git commit -m "Extension: attachment list, download, delete"`.

### Task 6b: Attachments pane, hand-off, popup-close bug, version (amendment D19-D23)

**Files:**
- Modify: `extension/popup/popup.html`, `extension/popup/popup.css`, `extension/popup/popup.js`, `extension/popup/attachments-panel.js`, `extension/popup/tags-panel.js` / `sync-panel.js` only where they toggle visibility, `extension/background/sw.js` only if the hand-off needs it, `extension/manifest.json` (`"version": "1.7.0"`), 11 `_locales`
- Test: `test/attachments-panel.test.js`, `test/popup-markup.test.js`, `test/manifest.test.js`, `test/i18n-guards.test.js`; new pure helpers in `extension/lib/attachments-model.js` with tests in `test/attachments-model.test.js`

**Interfaces:**
- Produces (`attachments-model.js`): `attachmentsButton(count: number): { key: "attachmentsButtonAdd" | "attachmentsButtonOne" | "attachmentsButtonMany", count: number }`; `parseOpenAttachments(value: unknown): string | null` (returns the id for a non-empty string, else null).
- `mountAttachmentsPanel` keeps its Task 6/7 signature and behavior; its host becomes the sliding pane (`#attachPane`), plus `openPane(): void` / `closePane(): void` / `isOpen(): boolean` on the returned object, and the form button `#attachBtn` is updated on every `render`.

- [ ] **Step 1: Failing tests.** `attachmentsButton(0)` is the Add key, `(1)` the One key, `(3)` the Many key with count 3; `parseOpenAttachments("id")` is `"id"`, `""`/`null`/`5` are null. Panel tests: `render(snippetWithTwo)` sets the button label key to Many (count 2); clicking the button opens the pane (`isOpen()`), the back control closes it; toolbar view Add calls `chrome.storage.session.set({openAttachments: id})`, then sends `open-manager`, then `window.close()` (assert the order) and never calls `api.add`; the unsaved case keeps Add disabled with "Save the snippet first". `popup-markup`: `#attachments` section is gone from `#editor`; `#attachBtn` is inside `#editor`; `#attachPane` is a sibling panel next to `#tagsPanel`/`#syncPanel`; `popup.css` contains `prefers-reduced-motion`. `manifest.test.js`: version is `1.7.0`.
- [ ] **Step 2: Run** `node --test test/attachments-model.test.js test/attachments-panel.test.js test/popup-markup.test.js test/manifest.test.js test/i18n-guards.test.js`; Expected: FAIL.
- [ ] **Step 3: Implement.** Move the list/progress/failed rows into `#attachPane`; add `#attachBtn` to the form; slide-in via a CSS class (`translateX(100%)` to `0`, transition under `@media (prefers-reduced-motion: no-preference)`), applied to the attachments, tags and sync panels with one shared rule; panels are `inert`/`aria-hidden` while closed; existing `hidden` behavior of tags/sync (guards, `applyOpenPanel`) keeps working. Toolbar Add: set the session key, send `open-manager`, `window.close()`. Manager pickup per D22 as `applyOpenAttachments()` called at boot and from the existing `storage.onChanged` listener (`popup.js:661`), using `parseOpenAttachments`. Escape closes the pane when open and nothing else is armed. New keys (all 11 locales, English text; Task 10 translates): `attachmentsButtonAdd`, `attachmentsButtonOne`, `attachmentsButtonMany` (count placeholder with example), `attachmentsBack`. Remove keys that become unused.
- [ ] **Step 4: Run** `npm test`; Expected: PASS. Manual (human): toolbar popup: Add attachments closes the popup and the manager opens on that snippet with its pane open; N attachments in the popup lists, downloads, deletes; slide animation for Attachments, Tags, Sync; reduced-motion setting turns it off.
- [ ] **Step 5: Commit** `git commit -m "Extension: attachments pane, hand-off to the manager, close popup, 1.7.0"`.

---

### Task 7: Extension add flow (manager only)

**Files:**
- Modify: `extension/popup/attachments-panel.js`, `extension/popup/popup.html`, `extension/popup/popup.js`, `extension/popup/popup.css`, 11 `_locales`
- Test: `test/popup-markup.test.js`, `test/i18n-guards.test.js`

**Interfaces:**
- Consumes: `api.add` (Task 5), `view` from `viewFromSearch`.
- Produces: panel gains the "Add attachment(s)" button: in `view === "window"` it opens a hidden `<input type="file" multiple>`; in `view === "toolbar"` it sends `{type: "open-manager"}` (existing message in `sw.js`) and closes nothing else. Panel exposes `isUploading(): boolean`.

- [ ] **Step 1: Failing tests:** markup contains the add button and the hidden multi file input; every new `data-i18n` key exists in en and all locales.
- [ ] **Step 2: Run** `node --test test/popup-markup.test.js test/i18n-guards.test.js`; Expected: FAIL.
- [ ] **Step 3: Implement.** Per-file progress row (name, percent from `onProgress`, a Cancel link wired to the `AbortSignal`); `NO_SPACE` shows needed vs free (`formatSize`); the button is disabled when offline/unlinked/snippet is unsaved ("Save the snippet first": attachments need a stored snippet id); a `beforeunload` handler is registered while `isUploading()` and removed after. New keys: `attachmentAdd`, `attachmentUploading`, `attachmentCancel`, `attachmentNoSpace`, `attachmentUploadFailed`, `attachmentSaveFirst`, `attachmentLeaveWarning` (placeholders for numbers need `placeholders` blocks with examples).
- [ ] **Step 4: Run** `npm test`; Expected: PASS. Manual: add two PDFs and a 20 MB file in the manager, close the window mid-upload (browser prompt appears), popup button opens the manager.
- [ ] **Step 5: Commit** `git commit -m "Extension: add attachments in the manager"`.

### Task 8: Extension snippet delete with attachments

**Files:**
- Modify: `extension/popup/popup.js` (the `deleteBtn` handler, `popup.js:549`), 11 `_locales`
- Test: `test/i18n-guards.test.js`; the decision logic as a pure function in `extension/lib/attachments-model.js`: `deletePlan(attachments, { linked, online }): "plain" | "prompt" | "blocked-offline" | "warn-unlinked"` with tests in `test/attachments-model.test.js`

- [ ] **Step 1: Failing tests:** `deletePlan([], any)` is `"plain"`; with entries: linked+online `"prompt"`, linked+offline `"blocked-offline"`, unlinked `"warn-unlinked"`.
- [ ] **Step 2: Run** `node --test test/attachments-model.test.js`; Expected: FAIL.
- [ ] **Step 3: Implement** `deletePlan` and wire the delete button: after the existing "Really?" step, `prompt` shows `askConfirm(t("attachmentDeleteAll", [count]), cancel, confirm, ...)` and then `api.deleteSnippet(id)`; `warn-unlinked` shows the "files remain in Dropbox" confirm and calls `deleteSnippet(id, {unlinkedOk: true})`; `blocked-offline` shows a status message and does nothing. Keys: `attachmentDeleteAll`, `attachmentDeleteKeep`, `attachmentDeleteOffline`.
- [ ] **Step 4: Run** `npm test`; Expected: PASS. Manual: delete a snippet with attachments online (folder gone in Dropbox after the call), offline (blocked), unlinked (warning).
- [ ] **Step 5: Commit** `git commit -m "Extension: delete a snippet together with its attachments"`.

### Task 9: PWA attachments

**Files:**
- Create: `pwa/js/attachments-view.js`
- Modify: `pwa/app.js`, `pwa/js/session.js` (expose the `createAttachments` instance built from `folder` and the app's store), `pwa/js/editor.js` (delete flow), `pwa/index.html`, `pwa/style.css`, `pwa/js/strings.js`, `pwa/sw.js` cache list if it names files
- Test: `test/pwa-guards.test.js`, `test/pwa-build.test.js`, `test/pwa-attachments.test.js` (create)

**Interfaces:**
- Consumes: `createAttachments`, `attachmentRows`, `deletePlan`, `formatSize` (Tasks 1, 5, 8).
- Produces: `renderAttachments(host, { snippet, api, linked, online, t, toast })` (DOM via `createElement`/`textContent` only).

- [ ] **Step 1: Failing tests:** `pwa-guards` (strings used exist and none unused, no `innerHTML`); `pwa-attachments.test.js` with the repo's fake DOM approach (see `test/pwa-rich-view.test.js`): rows render names as text (a name containing `<b>` appears literally), Delete becomes Really? on first click and calls `api.remove` on the second, disabled when `online` is false.
- [ ] **Step 2: Run** `node --test test/pwa-guards.test.js test/pwa-attachments.test.js`; Expected: FAIL.
- [ ] **Step 3: Implement:** attachment list in `renderDetail` (`app.js:140`), open via `api.link` then `window.open`, an **Add files** button with `<input type="file" multiple>` and per-file progress, snippet delete in the editor uses `deletePlan` and `api.deleteSnippet`. Strings added to `strings.js`.
- [ ] **Step 4: Run** `npm test`; Expected: PASS. Manual on the phone after deploy: add a photo from the picker and a PDF, open, delete, delete a snippet with attachments.
- [ ] **Step 5: Commit** `git commit -m "PWA: attachments"`.

### Task 10: Size warning, translations, docs, release

**Files:**
- Modify: `extension/lib/limits.js`, `test/limits.test.js`, `extension/_locales/*/messages.json` (`largeWarning` text plus the new keys), `docs/spec.md` (new row), `docs/privacy-policy.md`, `README.md`, `extension/manifest.json` (`"version": "1.7.0"`), `test/manifest.test.js` if it pins the version
- Modify: `docs/translations.md` only if the CSV workflow changes

- [ ] **Step 1: Failing tests:** `limits.test.js`: `largeWarning("x".repeat(10000))` is `null`, `10001` bytes returns `{kb: 10}`.
- [ ] **Step 2: Run** `node --test test/limits.test.js`; Expected: FAIL.
- [ ] **Step 3: Implement:** `LARGE_SNIPPET_BYTES = 10000`; rewrite `largeWarning` text in en to mention attachments; translate all new keys for the 10 non-English locales with the existing `scripts/l10n-export.js` / `l10n-import.js` CSV workflow (complete sentences, see `docs/translations.md`); privacy policy: files are uploaded to `attachments/` in the app folder, temporary links are opened in a tab, same hosts; `docs/spec.md` row 24 for attachments; README feature line and a note that all devices should be on 1.7.0 (older versions drop the manifest on their next save).
- [ ] **Step 4: Run** `npm test`; Expected: PASS, no `LENGTH` warnings worth fixing beyond the existing pattern.
- [ ] **Step 5: Commit** `git commit -m "Attachments: size warning, translations, docs, 1.7.0"`.

---

**Order:** Tasks 1-8 are done. Run Task 6b next, then Task 9 (PWA), then Task 10. Task 6b adjusts the UI built in Tasks 6-8.

**Self-review notes:** every spec decision maps to a task (D1 T6, D2 T5-T9, D3/D4 T1, D5/D5a T4-T5, D6 T4, D7 T3-T5, D8 T7, D9/D10 T5-T6, D11 T5/T8/T9, D12 T5, D13 T2, D14 T1, D15 T5-T6, D16 T6, D17 T10, D18 no code). The three clarifications above deviate from the spec text on purpose and are listed at the top for review.
