# Mobile PWA milestone 2: create, edit, delete — design

Status: draft for review, 2026-12-18. Builds on `2026-12-17-mobile-pwa-design.md` (milestones: 1 read/search/copy, shipped; 2 this document; 3 rich editor). Source: Sven's requests in the Q&A of 2026-12-17/18.

## Intent

- Milestone 1 made the Android app a reader. Milestone 2 makes it a full two-way peer of the extension for text, Markdown and HTML snippets: create, edit, delete, change type, edit tags, manage tags.
- Goal: Sven never needs the desktop to add or fix a snippet. Changes made on the phone reach the extension through Dropbox, and the other way round, with the extension's existing conflict behaviour.

## Goals

- Create (`+ New`), edit (read-only first, then **Edit**), delete (two-step, as in the extension) snippets of type `text`, `md`, `html`.
- Type switching between those three, with the extension's conversion notice (`type-convert.js`).
- Tag editing in the editor (chips with suggestions) and **Manage tags** (list with counts, rename, delete, applied to every snippet).
- Same rules as the extension: names unique case-insensitively, content required, tags normalized.
- Sync with the extension's engine: push after save, pull on open or Refresh, offline edits wait, newer edit wins, mass-change guard asks the user.

## Non-goals

- Rich snippets: view-only in this milestone. Edit is disabled with a note; they cannot be created or converted to. Their content is never altered by sync. (Milestone 3.)
- Import / export / restore, full-width view mode, i18n (unchanged from milestone 1).
- Background sync (Android gives no reliable timer). Sync runs when the app is open.
- Editing in two app windows at once beyond what Web Locks already serialise.

## Anti-goals

- The phone must never silently overwrite or delete data written by the extension or another device. A sync that would change a lot at once asks first (existing guard).
- No second storage format. The snippet files in Dropbox stay exactly as the extension writes them.
- No HTML-writing DOM methods in `pwa/` (guard test stays). Shared extension modules that build toolbar DOM live in `pwa/lib` and are outside that guard, as today.

## Constraints

- Everything from the milestone 1 design still holds: shared origin `sniemetz.github.io` (no other Pages sites), tokens and snippets unencrypted in the browser, snippet text reaches the page only as text, one Dropbox app (key `c3406m2riokk0lp`, App folder).
- `createStore(area)` and `runSync({ store, folder, state, now, resolve, firstLink })` are written against interfaces; `store.js` uses `navigator.locks` when present (available in the PWA).
- `createSyncState(area)` keeps the sync record under area key `sync` (`{ synced, status, code, decision, lastSync, ... }`).
- Dropbox folder contents are the source of truth; a phone-local copy can always be rebuilt by a full pull.

## Approaches considered

Storage and sync:

- A. Run the extension's `createStore` on the PWA's IndexedDB key/value area (`meta` list plus one `c:<id>` key per snippet) and call `runSync` unchanged. All validation, locking, tag operations and sync rules are the same code the extension runs and tests. Milestone 1's separate `snippets` store and `refreshRead` go away; the first run after the update drops the old cache and does one full pull.
- B. Keep milestone 1's `snippets` object store and write an adapter that mimics the store API for the engine. Keeps the cache shape, but duplicates validation and tag logic that would then drift from the extension.
- Chosen: A (my call; Sven approved the direction as "reuse the extension's behaviour"). The cache is only a cache, so dropping it costs one pull.

Where sync runs:

- A. In the page, serialised with `navigator.locks.request("snippet-sync", ...)`. Simple, works while the app is open. Chosen.
- B. In the service worker, like the extension. Needs a message channel and Android may kill the worker; no benefit without background triggers. Rejected.

Editor reuse:

- A. New PWA screens around the extension's pure modules (`md-edit`, `html-edit`, `type-convert`, `dirty`, `editor-ui` rules, `editor-sync` classification, `tags`) and the shared toolbars (`md-toolbar`, `html-toolbar`, `syntax-toolbar`, which take a `t()` for labels). Chosen.
- B. Port `popup.js` (711 lines, extension-specific DOM and messaging). Rejected.

## Decisions (Sven)

- Existing snippets open read-only with an **Edit** button; new snippets open straight in the editor (as in the extension).
- Editor: full screen on the phone, right-hand pane on a tablet. **Cancel** / **Save**; Save only when changed and content not empty; unsaved changes ask before discarding; Delete is two-step.
- Conflict behaviour, mass-change prompt and the "changed in Dropbox while editing" notice are the extension's.
- Tag management: in this milestone.
- Offline edits sync at the next open or Refresh.

## My calls (listed for review)

- Push right after a save or delete when online; a status line shows saved / syncing / not yet synced.
- Manage tags lives in the header menu.
- Rich snippets view-only until milestone 3; the type picker offers Plain text, HTML, Markdown only.
- First sync after sign-in uses `firstLink: true`, as the extension does.
- Before the first write release, Sven copies `Apps/ChromeSnippets/` in Dropbox as a backup (the extension's Export also works). The release notes say so.

## Design

Data:

- IndexedDB `kv` store (area): `meta`, `c:<id>`, `sync`, plus the existing `dropboxAuth`, `dropboxPending`, `pwaState`, `account`, `sessionUnverified`. The `snippets` object store and the `synced` key from milestone 1 are removed by a schema upgrade (DB version 2).
- `store = createStore(area)`. List screen: `store.listMeta()` (previews are in meta, no content reads); search: `store.search({ query, tag })`; detail and editor: `store.get(id)`.
- Sign-out and the different-account wipe remove every key (`meta`, `c:*`, `sync`) via the area, not only the old snippet table.

Sync:

- `syncNow()`: under the lock, `runSync({ store, folder: session.folder, state: createSyncState(area), firstLink })`; then reload the list. Triggers: app open (when online), Refresh, after Save/Delete, when the browser comes back online.
- Status shown in the header: syncing, synced time, offline, "sign in again" (existing reauth banner), skipped files count.
- Mass-change guard: when `state.status === "needs-decision"`, a dialog shows the counts and reason from `state.decision` with the two choices (Dropbox version / this device), calling `runSync({ resolve: "folder" | "local" })`.
- Deletes propagate through the engine (`deleteFile` when the local copy was deleted and the file is unchanged).

Screens:

```
List:   [search][tag ▾]  ...                    [+ New]
Detail: [type] Name / chips / text / [Copy][Copy as text][Edit]
Editor: [Cancel]  Name  [Save]
        type picker · toolbar (md, html) · text area · tag chips · [Delete]
Menu:   account · Manage tags · Sign out · sync status
```

- Editor state rules come from `editorUi` / `formDirty` / `escapeAction`-style logic in the extension (view vs edit, Save enabled, discard prompt). Errors from the store (`NAME_REQUIRED`, `CONTENT_REQUIRED`, `DUPLICATE_NAME`) show inline.
- Type switch: `convertContent(from, to, content)` and `switchNotice(...)` for the notice.
- External change while editing: after each sync compare the open snippet's `modified` with the loaded one (`classifyExternalChange`): deleted → notice; changed and dirty → notice with Reload; changed and clean → refresh.
- Toolbar buttons keep focus in the text area (`mousedown` and `pointerdown` default prevented). The milestone 1 spike showed this is required on Android; verify on the phone because the shared toolbar currently prevents `mousedown` only.

Manage tags: `tagCounts` list; rename and delete use `store.renameTag` / `store.deleteTag` (they stamp `modified`, so the engine pushes the touched snippets), then sync.

## Risks

- A second writer next to the extension: a bug could overwrite or delete real snippets. Mitigations: the extension's engine and guard, the two-device engine tests below, and the manual backup before first use.
- Cache rebuild on the first run after the update (one full pull; fine at expected volume).
- Android-specific editing quirks in textarea toolbars (IME, selection handles); the spike's focus finding covers the main one.
- The whole `meta` list is rewritten on every write (as in the extension); at a few thousand snippets this is still small on IndexedDB.

## Verification

- Engine tests with two stores (`createStore(memArea())` as the "extension" and `createStore(createArea(fake IDB))` as the "phone") syncing through `fakeDropbox`: create on either side appears on the other; edits on both sides, newer wins; delete propagates; name clash handled; mass-change guard prompts and both resolutions work; offline edit pushes at the next run; a rich snippet round-trips byte-for-byte.
- Unit tests for the new view-models (editor state, tag manager list, status line) and the DB upgrade (old `snippets` store removed, kv keys kept).
- Guard test extended to the new `pwa/` files; build import-closure test covers the new shared modules.
- Phone acceptance: create, edit, delete, type switch, tags, Manage tags, offline edit then reconnect, and each change seen in the extension after its sync (and the reverse).

## Left to the builder

- Exact screen styling, strings, and the tablet breakpoint behaviour for the editor.
- The list of shared modules added to the build allowlist (store, sync engine and planner, sync state, name clash, dirty, editor rules, type convert, md/html edit and toolbars).
- The `t()` keys and CSS the shared toolbars need in the PWA.
- How to rehearse against a copy of the real folder before the first real use (for example a throwaway Dropbox app seeded with a copy of `Apps/ChromeSnippets/`), if Sven wants it in addition to the backup.

## Docs to update at release

- `docs/spec.md` row 23 (write support), README Android section (add, edit, delete; backup advice), `docs/privacy-policy.md` (the app now writes to the user's Dropbox folder).

## Known limitations (accepted at the milestone 2 review)

- **Equal `modified`, different content:** the engine pushes the local version (shared with the extension). Only a clock tie between devices triggers it; clock skew already affects "newer edit wins" the same way.
- **Unknown fields:** the phone writes only the snippet fields it knows (`createDropbox.write`). If a future extension version adds a field to the snippet files, a phone push of that snippet drops it. Rich `content` round-trips byte for byte. Revisit when the file format changes: preserve unknown fields on write, or push only changed snippets.
- **Sync snapshot race:** a run plans from the metas read at its start; a phone save landing mid-run on a file the other side just changed can be overwritten (shared engine, narrow window).
- **Sign-in again while offline** counts as a different account and wipes the cache, including unpushed edits (fail closed).
