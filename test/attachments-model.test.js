import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeAttachments, isSafeName, attachmentPath, attachmentRows, formatSize, deletePlan } from "../extension/lib/attachments-model.js";

test("normalizeAttachments drops hostile entries and duplicate names", () => {
  const raw = [{ name: "../x", id: "a", size: 1 }, { name: "a.pdf", id: "id:1", size: 5 }, { name: "A.PDF", id: "id:2", size: 6 }, null, "x"];
  assert.deepEqual(normalizeAttachments(raw), [{ name: "a.pdf", id: "id:1", size: 5 }]);
});
test("normalizeAttachments: non-array gives []; bad id and size dropped", () => {
  assert.deepEqual(normalizeAttachments("x"), []);
  assert.deepEqual(normalizeAttachments(undefined), []);
  assert.deepEqual(normalizeAttachments([{ name: "a", id: 1, size: 1 }, { name: "b", id: "i", size: -1 }, { name: "c", id: "i", size: NaN }, { name: "d", id: "i", size: 0 }]), [{ name: "d", id: "i", size: 0 }]);
});
test("isSafeName", () => {
  for (const bad of ["", ".", "..", "a/b", "a\\b", "a\u0000b", "a\nb", "x".repeat(256), 5, null]) assert.equal(isSafeName(bad), false, String(bad));
  for (const ok of ["a b.pdf", "x".repeat(255), "...", ".hidden"]) assert.equal(isSafeName(ok), true, ok);
});
test("attachmentPath", () => {
  assert.equal(attachmentPath("s1", "a b.pdf"), "/attachments/s1/a b.pdf");
  assert.throws(() => attachmentPath("s1", "a/b"));
  for (const bad of ["", "..", "a/b", "../x", "a\\b", "a\nb", null, 5]) assert.throws(() => attachmentPath(bad, "a.pdf"), /unsafe/, String(bad));
});
test("formatSize", () => {
  assert.equal(formatSize(0), "0 B");
  assert.equal(formatSize(1536), "1.5 KB");
  assert.equal(formatSize(12.3 * 1024 * 1024), "12.3 MB");
});
test("attachmentRows disables actions unless linked and online", () => {
  const a = [{ name: "a.pdf", id: "i", size: 1536 }];
  assert.deepEqual(attachmentRows(a, { linked: true, online: true }), [{ name: "a.pdf", sizeText: "1.5 KB", canOpen: true, canDelete: true }]);
  for (const o of [{ linked: false, online: true }, { linked: true, online: false }]) {
    const [r] = attachmentRows(a, o);
    assert.equal(r.canOpen, false);
    assert.equal(r.canDelete, false);
  }
});

import { attachmentErrorKey } from "../extension/lib/attachments-model.js";
import { loadMessages } from "./helpers/i18n.js";

test("attachmentRows: unlinked or offline disables both actions but keeps the rows", () => {
  const a = [{ name: "a.pdf", id: "id:1", size: 2048 }];
  for (const st of [{ linked: false, online: true }, { linked: true, online: false }]) {
    assert.deepEqual(attachmentRows(a, st), [{ name: "a.pdf", sizeText: "2.0 KB", canOpen: false, canDelete: false }]);
  }
});

test("attachmentErrorKey maps every code to an existing en key, unknown to the generic key", () => {
  const en = loadMessages("en");
  for (const code of ["OFFLINE", "NOT_LINKED", "FILE_MISSING", "SNIPPET_GONE", "MANIFEST_FAILED", "NO_SPACE", "UPLOAD_FAILED", "ABORTED"]) {
    const key = attachmentErrorKey(code);
    assert.ok(en[key], `${code} -> ${key}`);
    assert.notEqual(key, attachmentErrorKey("NOPE"), code);
  }
  assert.equal(attachmentErrorKey(undefined), "attachmentErrorGeneric");
  assert.ok(en.attachmentErrorGeneric);
});

test("deletePlan", () => {
  const one = [{ name: "a", id: "i", size: 1 }];
  for (const s of [{ linked: true, online: true }, { linked: false, online: false }]) assert.equal(deletePlan([], s), "plain");
  assert.equal(deletePlan(one, { linked: true, online: true }), "prompt");
  assert.equal(deletePlan(one, { linked: true, online: false }), "blocked-offline");
  assert.equal(deletePlan(one, { linked: false, online: true }), "warn-unlinked");
  assert.equal(deletePlan(one, { linked: false, online: false }), "warn-unlinked");
});

import { attachmentsButton, parseOpenAttachments } from "../extension/lib/attachments-model.js";

test("attachmentsButton picks the Add, One or Many label", () => {
  assert.deepEqual(attachmentsButton(0), { key: "attachmentsButtonAdd", count: 0 });
  assert.deepEqual(attachmentsButton(1), { key: "attachmentsButtonOne", count: 1 });
  assert.deepEqual(attachmentsButton(3), { key: "attachmentsButtonMany", count: 3 });
});

test("parseOpenAttachments accepts only a non-empty string", () => {
  assert.equal(parseOpenAttachments("id"), "id");
  for (const v of ["", null, undefined, 5, {}]) assert.equal(parseOpenAttachments(v), null);
});
