# Mobile PWA (search, copy, create, edit) — design

Status: draft for review, 2026-12-17. Source: spec "Chrome Snippets: Mobile PWA Spec" (Sven, 2026-12-17) plus the Q&A below. Scope was widened from read-only to the extension's create/edit abilities.

## Intent

- Chrome Android has no extensions. Snippets already sync to Dropbox (`/<uuid>.json`), but Dropbox cannot search that content.
- Goal: on Android, find a snippet by text, paste it into another app, and also create and edit snippets there.
- The PWA is a full sync peer of the extension, with Dropbox as the bridge.

## Goals

- Full-text search over snippets (same fields and matching as the extension).
- Copy (two modes, see Copy).
- Create, edit, delete snippets, with all four types (text, rich, html, md), type switching, tags, tag management.
- Same Dropbox conflict behaviour as the extension.
- Works offline (shell + IndexedDB); edits made offline sync on the next refresh.
- Install via "Add to Home Screen". No Play Store.
- Dropbox JSON stays the single source of truth. No change to the file format.

## Non-goals (v1)

- Insert/autofill into other apps (needs AutofillService / Accessibility; native work).
- Import / export / restore (deferred).
- Full-width view mode (phone space is limited; tablet gets the split view instead).
- Play Store / APK / TWA.
- Shared storage with the extension.
- i18n (about 10 UI strings in the read stage, more with editing; keep all strings in one object so locales can be added later).
- Background or periodic sync (unreliable on Android).

## Anti-goals

- Never render snippet content as HTML in the app (the token lives in the same origin).
- No second sync system, no second Dropbox app.
- The PWA must never silently overwrite or delete data written by the extension.

## Constraints

- Public repo, GitHub Pages. Origin `sniemetz.github.io` is shared by all Pages sites of the account (none other today). **Do not add other Pages sites on this origin**: they could read the token from storage.
- Refresh token and plaintext snippets sit in browser storage; the device lock is the protection (same exposure class as the extension). Document in the privacy policy.
- `html` and `md` snippets have no sanitizer (extension spec); synced files can carry active HTML.
- Dropbox app: app-folder, key `c3406m2riokk0lp`, scopes `files.content.read`, `files.content.write`, `files.metadata.read`, `account_info.read` (README). Reused, because a separate app sees a different folder. Multi-Workspace OAuth is already ON.
- The extension's sign-in sends no `redirect_uri`, and the README says to register none. Whether registering one on the live app changes the extension's code display is **unverified** (Dropbox documents `redirect_uri` as optional for the code flow). Do not touch the live app until the spike shows the redirect flow is worth it; then re-test extension sign-in. Removing the URI reverts it.
- Pages serves the repo root or `/docs` only; `/docs` holds specs. Deploy therefore uses a GitHub Actions workflow.

## Approaches considered

OAuth:

- A. Redirect flow with `redirect_uri` = the Pages URL: one-tap sign-in. Risk: on Android the redirect may open a Chrome tab, not the installed app, so the token lands in the wrong storage context; also needs a change to the live Dropbox app.
- B. Code-paste (same as the extension): no registration change, works anywhere, clunky on a phone.
- Chosen: spike A on a throwaway Dropbox app. If it lands in the installed PWA, consider registering the URI on the live app (after the checks above). Otherwise ship B.

Sync:

- A. Stored `list_folder` cursor: more state, reset handling; the extension does not do it.
- B. Reuse the extension's model: list folder, compare `server_modified` and local `modified` against the last-synced record (`planSync`, `sync-engine.js`), fetch or push what changed, conflict flow via `decideClash`, delete flows.
- Chosen: B. The PWA gets an IndexedDB store adapter in place of `chrome.storage`.

Shared code:

- A. Copy modules into `pwa/` by hand: will drift.
- B. The workflow copies the shared modules from `extension/lib` into the deployed site; they are tested once with the existing node tests.
- Chosen: B. Modules that touch `chrome.*` (store, parts of the engine) need a storage abstraction first (builder task).

Delivery:

- One release, built in gated milestones (below). Rich editing is the risky piece, so it comes last and can be held back.

## Decisions (Sven)

- Reuse the extension's Dropbox app registration; spike the redirect flow.
- `html` / `md` shown as source text only (same as the extension).
- Token-at-rest risk is the user's, as in the extension; document it.
- Skip files that fail to parse, silently, no UI.
- Account check by `account_id` as in the extension; block syncing on mismatch; show the linked account; sign-out wipes the cache.
- Request persistent storage (`navigator.storage.persist()`).
- Search, sort, tag filter, dark mode: same as the extension. No locale in v1.
- Refresh on app open plus a manual button; edits made offline sync then.
- Conflicts: same behaviour and UI as the extension.
- Delete: same as the extension (confirm dialog). Dropbox keeps deleted files recoverable (retention depends on plan).
- Tag management: in. Import/export: deferred.
- Copy: **Copy** (`text/html` + `text/plain`) and **Copy as text** (`text/plain`). Android pastes one clipboard entry and the target app picks the format, so the choice is made at copy time. `md` Copy renders HTML with the vendored micromark + GFM (`lib/markdown.js`), bundled in the PWA (size to be measured).
- Phone: search box + list. **Tapping a row copies** (default Copy mode) and shows a "Copied" toast; a separate details control opens the detail view and the editor.
- Tablet: manager-style split view (list + detail), switched by CSS width. My call on the breakpoint.
- Success: open the PWA on Android, find a snippet by text, paste it; create and edit snippets there with changes syncing to the extension and back.

## Design

Layout: `pwa/` (index.html, app.js, style.css, manifest.webmanifest, sw.js, icons) plus `.github/workflows/pages.yml`, which assembles `pwa/` and the shared modules and deploys.

Screens: sign-in (first run), list + search, detail (source text, copy buttons, edit, delete), editor, tag manager, sync status / account / sign-out. States: empty, offline, syncing, error, conflict.

Data: IndexedDB stores for snippets, last-synced records and settings; tokens in IndexedDB. Search via the extension's filter logic and `plainText()` previews.

Auth: PKCE public client (no secret), refresh token, access token refresh like `dropbox-auth.js`; sign-out revokes and wipes.

Security rules: content only ever via `textContent`; Markdown HTML exists only inside the clipboard payload, never in the DOM; `rich` goes through the sanitizer; the rich editor's contenteditable output is sanitized on save as in the extension.

Service worker: precache shell, versioned cache, "update available" prompt.

## Milestones

1. **Read:** sign-in, refresh (read side), search, list, copy (both modes), detail, sign-out, install. Shippable alone.
2. **Write:** IndexedDB store adapter, full sync engine reuse (push, conflicts, delete, name clash, account check), text/md/html editors, type switching, tags and tag manager, delete.
3. **Rich:** contenteditable editor + toolbar on Android. Risks: soft keyboard, selection handles, toolbar vs keyboard space. Can be held back (edit rich on desktop) if rough.

## Risks

- Second writer next to the extension: a sync bug could overwrite or delete real snippets. Mitigation: reuse `planSync` and the mass-change guard (`reason`), tests on the engine with fakes, try against a copy of the folder before the real one.
- Rich editing on Android (above).
- Accidental copies from tap-to-copy while scrolling (toast makes it visible; revisit if annoying).

## Spike (before the plan)

Throwaway page on Pages, tested on the Android phone:

1. Redirect flow on a **throwaway Dropbox app**: does Dropbox's redirect return to the installed PWA or to a Chrome tab?
2. CORS: `list_folder`, `/files/download`, and `/files/upload` from the browser, against the real app folder with code-paste (use a test file name, delete after).
3. Clipboard: `ClipboardItem` with `text/html` + `text/plain` pastes correctly into common Android apps; `text/plain` alone too.
4. Installed-PWA storage persistence (`persist()` result).
5. Contenteditable editing on Android with a toolbar (early read on milestone 3 risk).

## Left to the builder

- Styling, icons, file layout inside `pwa/`.
- Storage abstraction for the shared store and engine; whether shared modules need refactors to be import-clean in the browser.
- Tablet breakpoint, details-control design.
- Test setup (reuse the node tests: parse, plan, engine with fakes, copy payloads).

## Docs to update at release

- `docs/spec.md` (new row), README (install on Android), `docs/privacy-policy.md` (browser storage of token and snippets on the device).
