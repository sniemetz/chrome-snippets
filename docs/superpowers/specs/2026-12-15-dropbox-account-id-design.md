# Dropbox account identity by `account_id`

Status: APPROVED by user 2026-12-15 (option A with (i)). Small change. Branch: `bugfix-1-6-2`.

## Why
- Dropbox notice (2026-12-15): apps must identify accounts by `account_id`, not email; several accounts may share an email once "Multi-Workspace OAuth" is on.
- Today `accountName()` returns display name, else email (`lib/dropbox.js`). The re-sign-in guard (`background/sw.js`, `sync-signin-dropbox`) compares that string with `st.account`. Two distinct accounts with the same name or email pass as one, and syncing the wrong account can delete local snippets.

## Decisions
1. Sync state gains `accountId` (default `""`). `account` stays, for display only.
2. Adapter `account()` replaces `accountName()`: returns `{ id, name }` (`id` = `account_id`, `name` = display name, else email, else `""`).
3. New pure `accountCheck(st, acct)` in `lib/sync-state.js` -> `"match" | "adopt" | "mismatch" | "unverified"`:
   - `acct` missing or without `id` -> `unverified`.
   - `st.accountId` set: equal ids -> `match`, else `mismatch` (name and email are never compared).
   - `st.accountId` empty (link made before this fix): equal names -> `adopt`, else `mismatch`. (i): one-time name fallback, then the id is stored.
4. First link stores `account: name` and `accountId: id`.
5. Re-sign-in: `match` and `adopt` proceed; `adopt` also stores `accountId`; both refresh `account` to the current display name. `mismatch` / `unverified` behave as today (tokens cleared, paused, same error codes and texts).

## Non-goals
- No UI or text change. No forced relink. The "Multi-Workspace OAuth" console setting stays off until the user tests two accounts (user's step).

## Testing
- Unit: `accountCheck` table; `account()` returns id and name (name falls back to email); `defaultState` has `accountId`.
- Manual: sign out/in on the same account (stays linked); existing linked install re-signs in (adopt).
