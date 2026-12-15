import { test } from "node:test";
import assert from "node:assert/strict";
import { formsEqual } from "../extension/lib/dirty.js";

const f = (o = {}) => ({ name: "n", content: "c", tags: ["a", "b"], ...o });

test("identical forms are equal", () => assert.equal(formsEqual(f(), f()), true));
test("changed name is not equal", () => assert.equal(formsEqual(f(), f({ name: "n2" })), false));
test("changed content is not equal", () => assert.equal(formsEqual(f(), f({ content: "c2" })), false));
test("changed tag order is not equal", () => assert.equal(formsEqual(f(), f({ tags: ["b", "a"] })), false));
test("extra tag is not equal", () => assert.equal(formsEqual(f(), f({ tags: ["a", "b", "c"] })), false));

test("forms equal except type are not equal", () => {
  const a = { name: "n", content: "c", tags: [], type: "text" };
  assert.equal(formsEqual(a, { ...a, type: "html" }), false);
  assert.equal(formsEqual(a, { ...a }), true);
});
test("a missing type counts as text", () => {
  const a = { name: "n", content: "c", tags: [] };
  assert.equal(formsEqual(a, { ...a, type: "text" }), true);
  assert.equal(formsEqual(a, { ...a, type: "html" }), false);
});

import { formDirty } from "../extension/lib/dirty.js";
const blank = { name: "", content: "", tags: [], type: "text" };
test("formDirty: on an empty new snippet the type alone is not a change", () => {
  assert.equal(formDirty({ ...blank, type: "html" }, blank, "new"), false);
});
test("formDirty: a new snippet with a name or content is a change whatever the type", () => {
  assert.equal(formDirty({ ...blank, name: "a" }, blank, "new"), true);
  assert.equal(formDirty({ ...blank, content: "c", type: "html" }, blank, "new"), true);
});
test("formDirty: a new snippet with only a tag (no name, no content) is not a change", () => {
  assert.equal(formDirty({ ...blank, tags: ["t"] }, blank, "new"), false);
});
test("formDirty: on an existing snippet a type change is a change; changing it back is not", () => {
  const base = { name: "n", content: "c", tags: [], type: "html" };
  assert.equal(formDirty({ ...base, type: "text" }, base, "edit"), true);
  assert.equal(formDirty({ ...base }, base, "edit"), false);
});
test("formDirty is false when nothing is open", () => {
  assert.equal(formDirty({ ...blank, name: "x" }, blank, "none"), false);
});

test("rich forms: equal content is clean; a type change counts on a saved snippet", () => {
  const base = { name: "n", content: "<p>x</p>", tags: [], type: "rich" };
  assert.equal(formDirty({ ...base }, base, "edit"), false);
  assert.equal(formDirty({ ...base, content: "<p>y</p>" }, base, "edit"), true);
  assert.equal(formDirty({ ...base, type: "text" }, base, "edit"), true);
});
