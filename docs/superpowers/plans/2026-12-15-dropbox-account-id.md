# Dropbox account_id Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Identify the linked Dropbox account by `account_id`, with a one-time name fallback for existing links.

**Architecture:** Adapter returns `{ id, name }`; a pure `accountCheck` in `sync-state.js` decides; `sw.js` stores and checks `accountId`.

**Tech Stack:** MV3 extension, ES modules, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-15-dropbox-account-id-design.md`

## Global Constraints
- No UI, i18n or error-text changes. No Claude attribution in commits. Add files by name.

## Review Focus
- Same display name, different `account_id` -> `mismatch` (Task 1 test).
- Legacy link (no `accountId`), same name -> `adopt`; different name -> `mismatch` (Task 1).
- Renamed account, same id -> `match`, label refreshed (Task 2 manual/code read).
- `get_current_account` without `account_id` -> `unverified`, never a silent match (Task 1).

---

### Task 1: Adapter and pure check
**Files:** Modify `extension/lib/dropbox.js`, `extension/lib/sync-state.js`, `test/dropbox.test.js`, `test/sync-state.test.js`, `test/helpers/fake-dropbox.js`.
**Interfaces:**
- Produces: `dropbox.account(): Promise<{ id: string, name: string }>` (replaces `accountName`); `id` = `account_id` or `""`; `name` = `name.display_name || email || ""`.
- Produces: `defaultState().accountId === ""`; `accountCheck(st, acct) -> "match"|"adopt"|"mismatch"|"unverified"` exported from `lib/sync-state.js`, rules per spec decision 3.
- [ ] **Step 1:** In `fake-dropbox.js` add `account_id: "dbid:AAA"` to the default `account`. Update tests: replace the `accountName` tests (dropbox.test.js, 4 places) with `account()`: returns `{id:"dbid:AAA",name:"Ada"}`; email fallback `{ account_id:"dbid:B", name:{}, email:"a@b.c" }` -> `{id:"dbid:B",name:"a@b.c"}`; missing `account_id` -> `id === ""`; the no-body/no-Content-Type test calls `account()`. In `sync-state.test.js`: `defaultState` deepEqual gains `accountId: ""`; add `accountCheck` tests: no acct -> unverified; acct without id -> unverified; ids equal (names differ) -> match; ids differ (names equal) -> mismatch; legacy + names equal -> adopt; legacy + names differ -> mismatch.
- [ ] **Step 2:** `node --test test/dropbox.test.js test/sync-state.test.js` -> Expected: FAIL.
- [ ] **Step 3:** Implement `account()` in `dropbox.js` (remove `accountName`); add `accountId: ""` to `defaultState` and `accountCheck` in `sync-state.js`.
- [ ] **Step 4:** Same command -> Expected: PASS. (`sw.js` still calls `accountName`: fixed in Task 2.)
- [ ] **Step 5:** Commit: `git add` the five files; `git commit -m "dropbox: account() returns account_id and name; accountCheck rules"`

### Task 2: Wire `sw.js`
**Files:** Modify `extension/background/sw.js` (~lines 169-205).
**Interfaces:** Consumes `dropboxAdapter().account()`, `accountCheck`, `accountId` state field.
- [ ] **Step 1:** Link handler: `const acct = await dropboxAdapter().account();` then `syncState.set({ linked: true, backend: "dropbox", account: acct.name, accountId: acct.id })`.
- [ ] **Step 2:** `sync-signin-dropbox`: `let acct = null; try { acct = await dropboxAdapter().account(); } catch {}`; `const verdict = accountCheck(st, acct)`. `unverified` -> existing ACCOUNT_UNVERIFIED branch; `mismatch` -> existing ACCOUNT_MISMATCH branch (both keep the clear/pause/badge steps). `match` / `adopt` -> `syncState.set({ status: "ok", code: "", message: "", account: acct.name, accountId: acct.id })` (this stores the id on `adopt`).
- [ ] **Step 3:** Import `accountCheck`. `node --check extension/background/sw.js`; `npm test` -> Expected: all pass.
- [ ] **Step 4:** Commit: `git add extension/background/sw.js && git commit -m "sync: check the linked Dropbox account by account_id"`

### Task 3: Docs
- [ ] Add one line to README notes later at release time (not now). Nothing else.
