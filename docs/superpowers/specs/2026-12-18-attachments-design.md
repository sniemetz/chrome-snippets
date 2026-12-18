# Attachments (1.7.0) — design

Status: draft for review, 2026-12-18. Target release: 1.7.0. Source: Sven's Q&A of 2026-12-18 (grill session). Builds on `2026-12-15-dropbox-account-id-design.md` (account identity) and the sync engine (`sync-plan.js`, `sync-engine.js`).

## Intent

- A snippet can carry files. The snippet is the metadata record (name, tags, notes) and the fast search target; the files are stored in Dropbox and fetched only when needed.
- Example: scans of ID documents. Open the extension or app, search "ID", download the one needed. Today: open Drive, navigate, pick. Metadata in the snippet makes finding fast; file contents are never searched.

## Goals

- Add, view/download, delete files on a snippet. Any file type.
- Works in the extension (add in manager; view/download/delete also in popup) and the PWA (all three).
- File names are searchable together with the snippet.
- Soft size warning for snippet text lowered to 10,000 bytes, with a hint to use an attachment.

## Non-goals

- No parsing, text extraction, thumbnails, rendering or running of files.
- No local file cache; no offline access to attachments.
- No sharing between users; single Dropbox account, single user.
- No resumable uploads across restarts. No hard cap on snippet text size.
- No attachments without Dropbox sync.

## Decisions

| # | Decision |
|---|---|
| D1 | Download on demand only. Click gets a Dropbox temporary link (`files/get_temporary_link`) and opens it; Dropbox serves every type with `Content-Disposition: attachment`, so the browser always downloads (spike 2026-12-18). Saving location is the browser's setting (it can be set to ask). No inline viewer, no `downloads` permission, no new host permission. Follow-up if Downloads clutter matters: whitelisted inline view via a `viewer.html` page (PDF/images/text only, never HTML/SVG, size cap). |
| D2 | Add, view/download and delete of attachments all require being online and linked to Dropbox. |
| D3 | Storage: `<app folder>/attachments/<snippetId>/<file>`. Dropbox's flat snippet listing (`<id>.json` in the app-folder root) ignores the subfolder. |
| D4 | Manifest: new optional key `attachments: [{name, id, size}]` in the snippet JSON (`id` = Dropbox file id). `write()` and `parseSnippetFile` must carry the key. Missing key = no attachments. Path is derived from snippet id plus name. |
| D5 | Duplicate names: upload with `autorename: true`; the manifest stores the name Dropbox returns (`name (1).pdf`). |
| D5a | Multiple files per add (`<input multiple>`), uploaded one after another with a progress row per file. The manifest is written after each file (read fresh remote JSON, append the entry, write), so every uploaded file is listed at once and a failure leaves a consistent state. The space check covers the total size of the batch. |
| D6 | Upload: single call below about 8 MB; chunked upload session above (`upload_session/start`, `append_v2`, `finish`), about 8 MB chunks, per-chunk retry (429 `Retry-After`, `incorrect_offset` resync), clean restart on failure, no persisted resume. No app-level size cap. |
| D7 | Before upload, call `users/get_space_usage`; warn (or block) with exact numbers if the file does not fit. A Dropbox `insufficient_space` failure is still shown as an error. |
| D8 | Adding runs in the manager window only (the popup closes on blur and kills fetches). "Add attachment(s)" in the popup opens the manager. A `beforeunload` trap warns while an upload is active. The PWA page stays open and adds directly (file picker). |
| D9 | UI: attachment list in the right pane below the content (or an extra pane on click). Each row: name, size, **Delete** pill. Click on the pill turns its text into **Really?**; a second click confirms. Popup: view/download/delete only. |
| D10 | Single delete order: delete the file, then rewrite the manifest. A failure between the two leaves a manifest entry for a missing file: visible and retryable. |
| D11 | Snippet delete (extension and PWA): if it has attachments, prompt "also delete all attachments" or cancel. Online only. Order: delete the `attachments/<id>/` folder (one `delete_v2` call), then the JSON. Exception: when not linked, delete is allowed with the warning "attachments in Dropbox will remain". A missing folder counts as success. |
| D12 | Sync: attachment add/delete reads the fresh remote JSON, changes only `attachments`, writes, then records the new `fileModified` in `synced`. They do **not** change `modified`. |
| D13 | Conflict rule: in `conflict()`, `attachments` always comes from the remote JSON, whoever wins on name/content/tags/type (newest wins as today). The "same" check ignores `attachments`; if only the manifest differs, pull. Non-conflict pushes need no change. |
| D14 | Search includes attachment names. |
| D15 | Export writes the manifest pointers only, not files. Import keeps pointers. Download of a missing file (404) shows "File not found" plus a **Remove entry** action (rewrites the manifest only). |
| D16 | Not linked or signed out: list attachments, disable add, view, delete, with a hint "Sign in to Dropbox". Account switch (account-id check): keep pointers; 404 handling covers it. Never strip manifests on a switch (destructive, not reversible by switching back). |
| D17 | Size warning (`limits.js`): `LARGE_SNIPPET_BYTES` 20,000 to 10,000, message mentions attachments. Still soft; no hard cap. Rough size: 10,000 bytes is about 1,650 plain English words, about 800 to 1,200 rich words, about 3,300 CJK characters. |
| D18 | A future "duplicate snippet" feature must not copy the manifest (two snippets would share one folder). |

## Amendments after first manual test (2026-12-18)

User feedback after trying Tasks 1-8 in the browser: search, upload and download work; the inline section is wonky and the popup bug below. Decided with the user:

| # | Decision |
|---|---|
| D19 | Layout (supersedes the placement in D9): the inline attachments section is removed from the editor form. The form shows one link-styled button (underlined, never pill-shaped, so it cannot read as disabled): **No attachments yet** (none) or **See attachments (N)** (one or more). The pane's own button reads **Upload attachments**. The button opens an attachments pane that slides in from the right and holds the list (name, size, Delete/Really? pill, File not found + Remove entry), the Add button, progress rows and failed rows (all D5-D16 behavior unchanged). The pane has a back control. |
| D20 | The same slide-in (CSS transform transition, about 150 to 200 ms, no transition under `prefers-reduced-motion`) is used for the Tags and Sync panels, so all three right-hand panels behave alike. |
| D21 | Toolbar popup (fixed 600x445, same two-pane layout as the manager): the button opens the pane in the popup, with list, download and delete. Upload attachments (the pane's button) hands off to the manager: the popup writes `chrome.storage.session` key `openAttachments: <snippetId>`, sends `open-manager`, then closes itself. Only saved snippets can carry attachments. |
| D22 | Hand-off pickup in the manager (same pattern as `openPanel`: read at boot and on `storage.onChanged`): clear the key, run `guardUnsaved`, reset the search/tag filter if it hides the snippet, select the snippet, open its pane. An unknown id is ignored. |
| D23 | Bug fix: the popup did not close after Add (`onAdd` sent `open-manager` without `window.close()`). Version bump to 1.7.0 in `extension/manifest.json` happens with this change. |
| D24 | Narrow per-snippet lock (`extension/lib/snippet-lock.js`, `withSnippetLock(id, fn)`): serializes each sync action for a snippet id (push, pull, conflict, delete) against the attachment manifest write (read, write, `setAttachments`); never held during uploads. Works across extension contexts (service worker sync vs popup/manager pages) via Web Locks `snippet:<id>`; falls back to an in-context promise chain where `navigator.locks` is missing. Accepted: (a) a pull that resolves a same-name clash also touches `other.id` under only `sn.id`'s lock, so a concurrent attachment write on `other.id` in the same run could be lost; (b) `attachments.deleteSnippet` is not under the lock, so a concurrent sync push can re-create the remote JSON (self-heals on the next sync). |

## Non-obvious risks

- `write()` today serializes a fixed field set, so `attachments` is dropped unless added (D4). Add a round-trip test.
- A stale device overwrites the manifest on a content conflict (D13). This is the main data-hygiene rule; test the phone-adds, desktop-edits-before-sync case.
- PWA memory on large uploads: chunking bounds it (D6).
- `docs/privacy-policy.md` says only snippet JSON goes to Dropbox. It must be updated to mention files, the temporary links, and the new folder, before release.
- Web Store: no new permissions expected (D1). Verify the listing text and privacy answers.

## Open items (spike before plan)

- ~~How Dropbox serves temporary links per type~~ Done: forced download for all types (see `2026-12-18-attachments-spike-results.md`).
- Android file picker in the PWA, including camera capture.
- Mock Dropbox with upload-session state for the tests.
- Where exactly the manager shows the list (below content vs. extra pane), and 11-locale strings (new keys).

## Out of scope for 1.7.0

- Resumable uploads, local caching, thumbnails, share-target intake in the PWA, a "repair from folder listing" action.
