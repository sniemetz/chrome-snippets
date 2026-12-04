# Cloud sync (Dropbox first) - design

Status: approved and implemented. Branch: `cloud-sync`. Builds on `2026-11-18-folder-sync-design.md`.
Items marked **[call]** are my decisions, open to correction.

## Intent
- Why: the local-folder backend asks the user to re-allow folder access repeatedly (Windows with a Drive sync folder, Linux with an rclone FUSE mount). It is not workable day to day.
- Goal: one-time setup, then periodic sync that survives Chrome restarts, with no further prompts.

## Goals
- Dropbox as a sync backend, signed in once.
- Same sync semantics as today: per-snippet `<uuid>.json` files, same planner, engine, guard and name-clash rules.
- Drive may follow later (see Approaches); the design must not block it.
- After Dropbox is verified working by the user, remove the local-folder backend.

## Non-goals
- Browsing or editing the synced files by hand in Dropbox is not a goal (app folder; files stay readable JSON, though).
- No Drive in this branch. No other providers. No server component.
- No change to planner, guard or clash logic.

## Anti-goals
- Any recurring prompt after setup (sign-in or permission) in normal use.
- Secrets in the repo. (PKCE needs no client secret; the Dropbox app key is public by design.)

## Constraints
- MV3 service worker does all sync; it can be killed at any time. Tokens live in `chrome.storage.local`, not in memory.
- Sign-in is the no-redirect code-paste flow (see "Decided: code-paste sign-in"); no `chrome.identity`.
- No OAuth redirect URI and no fixed manifest `key`: the sign-in does not depend on the extension ID.
- Setup: none for users (embedded public app key). Developers who register their own app: scoped access, "App folder", 4 scopes Submitted, PKCE on, no redirect URI.
- New permissions: host permissions `https://api.dropboxapi.com/*`, `https://content.dropboxapi.com/*` (no `identity`).
- The Dropbox app is registered once by the developer (scoped access, "App folder", scopes `files.content.read`, `files.content.write`, `files.metadata.read`, `account_info.read` **[call: list_folder and the account name need the last two]**); its public key is embedded in `lib/dropbox-config.js`.

## Approaches
- A (chosen): Dropbox first, Drive second, both behind the existing `folder` interface. Fastest path to the goal; proves the adapter contract before the harder Google auth.
- B: both at once. One large branch, two auth setups failing together.
- (Researched again 2026-12-05: see "Sync backends: options considered" at the end.)
- C: Drive only. Smallest scope but the hardest auth (Chrome-signed-in `getAuthToken`, Cloud consent screen must be "In production" or tokens expire after 7 days).
- Chosen by the user: A, with the option to drop Google if it is a hassle.

## Design
- **Adapter** `lib/dropbox.js`: `createDropbox({ fetch, auth })` returns the same shape as `createFolder`:
  - `permission()`: `"granted"` if a refresh token is stored and not marked invalid, else `"denied"`. Local check only, no network. So a network error counts as a skipped file and never as a lost permission.
  - `list()`: `files/list_folder` (+`continue`), only `<uuid>.json`; `fileModified` = `server_modified` in ms; throws `FolderReadError` on failure (an unlistable folder must not look empty).
  - `read(id)`: `files/download`, parsed with `parseSnippetFile`, id must match the file name.
  - `write(sn)`: `files/upload`, mode overwrite; returns `{ fileModified }` from the response.
  - `remove(id)`: `files/delete_v2`; "not found" is success.
  - Retries: honour `429`/`Retry-After`, 1 retry on 5xx/network **[call]**; otherwise surface the error (the engine already skips per file and retries next run).
- **Auth** `lib/dropbox-auth.js`: PKCE (S256) authorization-code flow.
  - Link (code-paste): `sync-dropbox-begin` makes PKCE, stores `{verifier, mode: "link"|"signin", createdAt}` in `chrome.storage.local` `dropboxPending` (expires after 15 min; dropped once Dropbox answered the exchange, kept on a network failure so Connect can be pressed again; removed by Cancel and unlink; overwritten by a newer begin) and returns the authorize URL (no `redirect_uri`, no `state`: a foreign code fails the PKCE exchange). The manager's Sync panel opens it in a tab; Dropbox shows a code; the user pastes it; `sync-link-dropbox`/`sync-signin-dropbox` `{code}` exchanges it (no `redirect_uri`) with `token_access_type=offline` and stores `{refresh, access, expiresAt}`. A worker killed or a manager closed between the two steps loses nothing: on mount the panel restores the paste field from the pending entry (mode tells link from sign-in).
  - Access token refreshed on demand, 60 s early. Refresh failure with `invalid_grant` marks the link invalid: status "paused", message "Sign in to Dropbox again", button "Sign in". This is the only recurring-prompt case (user revoked access).
  - Unlink: delete stored tokens, best-effort `auth/token/revoke`.
- **State**: sync state gains `backend: "folder" | "dropbox"` and `account` (display name/email from `users/get_current_account`). `folderName` is kept for folder links. Default for existing state is `"folder"`.
- **Service worker**: `doSync` builds the adapter from `backend`. New message `sync-link-dropbox` (inside `exclusive`, like `sync-link`): sign in, reset state, `firstLink: true` sync. Switching backend behaves like "Change folder": `synced` is reset and the first-link merge rules apply.
- **UI (sync panel)**: unlinked: "Sign in to Dropbox..." opens the Dropbox tab, then shows "Paste the code from Dropbox" + Connect + Cancel; linked Dropbox shows the account and "Sign in" when paused (same paste step). The toolbar popup never hosts the paste field (opening the tab closes it), so the `compact` gate's paused "Sign in" sends `open-manager` with `{panel:"sync"}` (session flag `openPanel`), and the manager opens directly on the Sync panel, which hosts the paste field.
- **Sign-in failure or cancel** **[call]**: existing link, `synced` map and handle stay untouched until sign-in succeeds; state is reset only after. Same for "Sign in again". A failed exchange consumes the pending verifier: the user starts the sign-in again. Cancel only hides the paste field.
- **Engine messages** **[call]**: the adapter supplies its own "must be re-allowed / sign in again" text; the engine only calls `permission()` and uses the adapter's message. Small engine change, behaviour unchanged for folders.
- **Old folder handle** **[call]**: kept after switching to Dropbox (user may switch back); deleted by unlink and by the final removal task.
- **Plan scope** **[call]**: the plan ends before removal. Removal is a separate, gated follow-up.
- **Removal of the folder backend**: a final task, done only after the user confirms Dropbox works across two machines and restarts. Existing folder links then show a one-time "Move to Dropbox" notice. **[call]**
- **Docs**: README Sync section, `docs/spec.md`, a section in the folder-sync design doc, memory handoff.

## Testing
- Unit tests with a fake `fetch` standing in for the Dropbox API (list with paging, download, upload, delete, 429, 5xx, expired token refresh, `invalid_grant`), a fake `identity`, and the existing engine tests run against the adapter.
- Pure parts (PKCE verifier/challenge, URL building, token expiry) get direct tests.
- Manual: link on two machines, restart Chrome, wait through two sync intervals, revoke access in Dropbox and see the sign-in banner.

## Left to the builder
- File layout and names inside `lib/`, request helper structure, exact retry timing, message and button wording, test fake design.

## Decided: code-paste sign-in with an embedded public app key
Supersedes the earlier `launchWebAuthFlow` design, the per-machine redirect URI decision (unpacked extension IDs differ per machine; a fixed `key` would change the current install's ID and orphan its storage) and the "no fixed key" concern. Verified against real Dropbox: authorize URL without `redirect_uri` makes Dropbox display an access code; the token endpoint accepts it with the PKCE verifier and no `redirect_uri`. The app key is a public client id (PKCE, no secret) and is embedded. Cost: one paste step. Same approach as Super Productivity.

## Sync backends: options considered (2026-12-05, parked)
Both were researched by read-only analysis against the current `folder` adapter seam (`permission/list/read/write/remove`, `sync-plan.js` compares `fileModified` for equality). No decision to build either. API facts marked (inferred) were not confirmed against the vendor docs.

Shared groundwork for any second backend: a backend factory in `background/sw.js` (today `doSync` calls `dropboxAdapter()` directly), a generic auth-lost error name (`isAuthLost` matches `DropboxAuthError`), a backend picker and per-backend panel in `popup/sync-panel.js`, manifest `host_permissions`, a privacy-policy section, and a fake HTTP helper like `test/helpers/fake-dropbox.js`. One backend at a time (the first-link merge already handles a switch); running both needs two `synced` maps and is not advised.

### GitHub (conditional go, parked)
- Recommended: fine-grained personal access token pasted by the user, Contents API, one `<uuid>.json` per snippet in a private repo; list via the trees API (one call), blob sha as `fileModified`; a write with a stale sha gives 409/422 (optimistic locking). Directory listings cap at 1000 entries, so list by tree or shard.
- Alternatives: Git Data API with one commit per sync (atomic, few calls, history; needs a batch/flush step the engine lacks); OAuth device flow (best UX, CORS from a service worker unconfirmed, `repo` scope is broad).
- Limits: first sync of ~2000 snippets by per-file writes is slow (secondary write limit about 80/min, inferred); later syncs are cheap. 20 kB snippets are far below the 1 MB file limit.
- Privacy: require a private repo (check `private: true`); snippets may hold secrets and git history keeps deleted ones; add a GitHub section to the policy.
- Effort: about 40-60% of Dropbox (token paste); 70-90% with device flow or batch commits. No verification hurdle, no extension ID change.
- Open decisions: replace or alongside; token paste vs device flow; flat, sharded or single JSON (single breaks per-snippet merge); per-file or batch commits; fixed or user-chosen repo; accept secrets in history.

### Google Drive (conditional no-go, parked)
- Recommended if wanted: hidden `appDataFolder`, one `<uuid>.json` per snippet, scope `drive.appdata` (non-sensitive). Needs an id to Drive file id mapping (cache or name query). `modifiedTime` or `version` serves as `fileModified`; `files.list` with `spaces=appDataFolder` gives deletion detection.
- Not recommended: visible Drive folder with `drive.file` (a second machine or reinstall may not see the files); one Google Doc per snippet (lossy HTML conversion, html and text types do not fit, edits in Docs break the modified-time conflict model); one Google Sheet (50k-character cell limit, no per-row change detection).
- Auth is the cost: `chrome.identity.getAuthToken` needs a Cloud project, an extension OAuth client and a fixed manifest `key`, which changes the extension ID and orphans unpacked installs' storage; it uses the Chrome profile's Google account and is Chrome-only. OAuth consent in "Testing" mode may expire tokens after 7 days (inferred); production needs basic brand verification, a privacy-policy URL and a verified domain.
- A first sync of ~2000 snippets is about 2000 reads and writes: call-heavy but within quota (inferred).
- Effort: about 60-80% of Dropbox. GitHub is the cheaper second backend if one is wanted.
- Open decisions: is the reach worth it given Dropbox works; hidden vs visible; accept the fixed key and ID change; replace or alongside.
