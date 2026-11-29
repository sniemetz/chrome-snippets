import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STORE_ERROR_KEYS } from "../extension/lib/store-errors.js";
import { makeT } from "./helpers/i18n.js";

test("every StoreError code thrown in store.js has a message key", () => {
  const src = readFileSync(new URL("../extension/lib/store.js", import.meta.url), "utf8");
  const codes = new Set([...src.matchAll(/new StoreError\("([A-Z_]+)"/g)].map((m) => m[1]));
  assert.ok(codes.size >= 5);
  for (const code of codes) assert.ok(STORE_ERROR_KEYS[code], `no message key for ${code}`);
});
test("the English texts are the ones the UI showed before", () => {
  const t = makeT("en");
  assert.equal(t(STORE_ERROR_KEYS.NAME_REQUIRED), "Name is required");
  assert.equal(t(STORE_ERROR_KEYS.DUPLICATE_NAME), "A snippet with this name exists");
  assert.equal(t(STORE_ERROR_KEYS.CONTENT_REQUIRED), "Content is required");
  assert.equal(t(STORE_ERROR_KEYS.NOT_FOUND), "Snippet no longer exists");
  assert.equal(t(STORE_ERROR_KEYS.TAG_REQUIRED), "Tag name is required");
});
