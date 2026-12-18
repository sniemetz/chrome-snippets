import { test } from "node:test";
import assert from "node:assert/strict";
import { addTags, removeTag } from "../pwa/js/tags-input.js";

test("addTags adds one tag, trimmed, in the spelling already used elsewhere", () => {
  assert.deepEqual(addTags(["a"], "  work ", ["Work", "home"]), ["a", "Work"]);
});
test("addTags splits on commas and ignores empty parts and duplicates (any case)", () => {
  assert.deepEqual(addTags(["a"], "b, A,, c ,", []), ["a", "b", "c"]);
});
test("addTags with blank text changes nothing", () => {
  assert.deepEqual(addTags(["a"], "   ", []), ["a"]);
});
test("removeTag removes by case-insensitive match and keeps the order", () => {
  assert.deepEqual(removeTag(["a", "B", "c"], "b"), ["a", "c"]);
  assert.deepEqual(removeTag(["a"], "zzz"), ["a"]);
});
