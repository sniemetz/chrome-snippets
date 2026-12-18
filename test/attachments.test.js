import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../extension/lib/store.js";
import { createAttachments, AttachmentError } from "../extension/lib/attachments.js";
import { memArea } from "./helpers/mem-area.js";

const file = (name, size = 3) => ({ name, size });

function setup({ remote = {}, space = { used: 0, allocated: Infinity }, online = true, linked = true } = {}) {
  const calls = [];
  const writes = [];
  const fail = {};
  const folder = {
    remote,
    async read(id) {
      calls.push(["read", id]);
      if (!(id in folder.remote)) throw Object.assign(new Error("nf"), { notFound: true });
      return structuredClone(folder.remote[id]);
    },
    async write(sn) {
      calls.push(["write", sn.id]);
      if (fail.write) throw new Error("write failed");
      if (fail.writeOnce) { fail.writeOnce = false; throw new Error("write failed once"); }
      writes.push(structuredClone(sn));
      folder.remote[sn.id] = structuredClone(sn);
    },
    async uploadAttachment(id, f) {
      calls.push(["upload", id, f.name]);
      if (fail.upload?.includes(f.name)) throw new Error("boom");
      if (fail.noSpace) throw Object.assign(new Error("ns"), { code: "NO_SPACE" });
      return { name: fail.rename?.[f.name] ?? f.name, id: "id:" + f.name, size: f.size };
    },
    async attachmentLink(id, name) {
      calls.push(["link", id, name]);
      if (fail.link) throw Object.assign(new Error("nf"), { notFound: true });
      return "https://x/" + name;
    },
    async removeAttachment(id, name) { calls.push(["removeAttachment", id, name]); if (fail.removeAtt) throw new Error("rm failed"); },
    async removeAttachments(id) { calls.push(["removeAttachments", id]); },
    async spaceUsage() { calls.push(["space"]); return space; },
  };
  const store = createStore(memArea(), { now: () => 1000 });
  const origRemove = store.remove;
  store.remove = async (id) => { calls.push(["store.remove", id]); return origRemove(id); };
  const att = createAttachments({ folder, store, isOnline: () => online, isLinked: async () => linked });
  return { att, folder, store, calls, writes, fail };
}
const names = (a) => a.map((x) => x.name);
const mk = async (store) => {
  const s = await store.add({ name: "S", content: "c", tags: [] });
  return s.id ?? s;
};

test("add two files: two entries, remote written per file, modified unchanged", async () => {
  const { att, store, folder, writes } = setup();
  const id = await mk(store);
  const before = (await store.get(id)).modified;
  folder.remote[id] = await store.get(id);
  const r = await att.add(id, [file("a.pdf"), file("b.pdf")]);
  assert.deepEqual(names(r.added), ["a.pdf", "b.pdf"]);
  assert.deepEqual(r.failed, []);
  assert.equal(writes.length, 2);
  assert.deepEqual(names(writes[0].attachments), ["a.pdf"]);
  assert.deepEqual(names(writes[1].attachments), ["a.pdf", "b.pdf"]);
  const sn = await store.get(id);
  assert.deepEqual(names(sn.attachments), ["a.pdf", "b.pdf"]);
  assert.equal(sn.modified, before);
  assert.equal(writes[1].modified, before);
});

test("add with unsynced snippet writes it first", async () => {
  const { att, store, writes } = setup();
  const id = await mk(store);
  await att.add(id, [file("a.pdf")]);
  assert.equal(writes.length, 2);
  assert.equal(writes[0].name, "S");
  assert.equal(writes[0].content, "c");
  assert.deepEqual(names(writes[1].attachments), ["a.pdf"]);
});

test("add for snippet gone everywhere rejects SNIPPET_GONE", async () => {
  const { att } = setup();
  await assert.rejects(att.add("nope", [file("a.pdf")]), (e) => e instanceof AttachmentError && e.code === "SNIPPET_GONE");
});

test("space pre-check rejects NO_SPACE before upload, with needed/free", async () => {
  const { att, store, calls } = setup({ space: { used: 90, allocated: 100 } });
  const id = await mk(store);
  await assert.rejects(att.add(id, [file("a", 8), file("b", 8)]), (e) => e.code === "NO_SPACE" && e.needed === 16 && e.free === 10);
  assert.equal(calls.some((c) => c[0] === "upload"), false);
});

test("allocated Infinity skips the check", async () => {
  const { att, store } = setup({ space: { used: 1e12, allocated: Infinity } });
  const id = await mk(store);
  const r = await att.add(id, [file("a", 1e9)]);
  assert.equal(r.added.length, 1);
});

test("first file fails, second still added", async () => {
  const { att, store, fail } = setup();
  const id = await mk(store);
  fail.upload = ["a.pdf"];
  const r = await att.add(id, [file("a.pdf"), file("b.pdf")]);
  assert.deepEqual(names(r.added), ["b.pdf"]);
  assert.deepEqual(r.failed, [{ name: "a.pdf", code: "UPLOAD_FAILED" }]);
  assert.deepEqual(names((await store.get(id)).attachments), ["b.pdf"]);
});

test("insufficient space during upload is reported as NO_SPACE in failed", async () => {
  const { att, store, fail } = setup();
  const id = await mk(store);
  fail.noSpace = true;
  const r = await att.add(id, [file("a.pdf")]);
  assert.deepEqual(r.failed, [{ name: "a.pdf", code: "NO_SPACE" }]);
});

test("autorenamed name lands in manifest", async () => {
  const { att, store, fail } = setup();
  const id = await mk(store);
  fail.rename = { "a.pdf": "a (1).pdf" };
  const r = await att.add(id, [file("a.pdf")]);
  assert.deepEqual(names(r.added), ["a (1).pdf"]);
  assert.deepEqual(names((await store.get(id)).attachments), ["a (1).pdf"]);
});

test("hooks: onFile phases and signal", async () => {
  const { att, store, fail } = setup();
  const id = await mk(store);
  fail.upload = ["b"];
  const ev = [];
  await att.add(id, [file("a"), file("b")], { onFile: (i, p) => ev.push([i, p]) });
  assert.deepEqual(ev, [[0, "start"], [0, "done"], [1, "start"], [1, "failed"]]);
});

test("offline add rejects OFFLINE, unlinked NOT_LINKED, no calls", async () => {
  let s = setup({ online: false });
  let id = await mk(s.store);
  await assert.rejects(s.att.add(id, [file("a")]), (e) => e.code === "OFFLINE");
  assert.equal(s.calls.length, 0);
  s = setup({ linked: false });
  id = await mk(s.store);
  await assert.rejects(s.att.add(id, [file("a")]), (e) => e.code === "NOT_LINKED");
  assert.equal(s.calls.length, 0);
});

test("remove deletes file then entry", async () => {
  const { att, store, calls } = setup();
  const id = await mk(store);
  await att.add(id, [file("a"), file("b")]);
  calls.length = 0;
  await att.remove(id, "a");
  assert.deepEqual(calls[0], ["removeAttachment", id, "a"]);
  assert.ok(calls.findIndex((c) => c[0] === "write") > 0);
  assert.deepEqual(names((await store.get(id)).attachments), ["b"]);
});

test("remove: failing manifest write leaves entry, file already gone", async () => {
  const { att, store, calls, fail } = setup();
  const id = await mk(store);
  await att.add(id, [file("a")]);
  fail.write = true;
  await assert.rejects(att.remove(id, "a"));
  assert.ok(calls.some((c) => c[0] === "removeAttachment"));
  assert.deepEqual(names((await store.get(id)).attachments), ["a"]);
});

test("dropEntry never calls removeAttachment", async () => {
  const { att, store, calls } = setup();
  const id = await mk(store);
  await att.add(id, [file("a")]);
  await att.dropEntry(id, "a");
  assert.equal(calls.some((c) => c[0] === "removeAttachment"), false);
  assert.deepEqual((await store.get(id)).attachments, []);
});

test("link returns url; missing file rejects FILE_MISSING", async () => {
  const { att, fail } = setup();
  assert.equal(await att.link("s", "a b"), "https://x/a b");
  fail.link = true;
  await assert.rejects(att.link("s", "a b"), (e) => e.code === "FILE_MISSING");
});

test("operations on one snippet are serialized", async () => {
  const { att, store, folder } = setup();
  const id = await mk(store);
  const order = [];
  const up = folder.uploadAttachment;
  folder.uploadAttachment = async (...a) => { order.push("s" + a[1].name); await new Promise((r) => setTimeout(r, 10)); const x = await up(...a); order.push("e" + a[1].name); return x; };
  await Promise.all([att.add(id, [file("a")]), att.add(id, [file("b")])]);
  assert.deepEqual(order, ["sa", "ea", "sb", "eb"]);
  assert.deepEqual(names((await store.get(id)).attachments), ["a", "b"]);
});

test("deleteSnippet: removeAttachments before store.remove", async () => {
  const { att, store, calls } = setup();
  const id = await mk(store);
  await att.add(id, [file("a")]);
  calls.length = 0;
  await att.deleteSnippet(id);
  assert.deepEqual(calls.map((c) => c[0]), ["removeAttachments", "store.remove"]);
  assert.equal(await store.get(id), undefined);
});

test("deleteSnippet blocked offline; unlinked only with unlinkedOk", async () => {
  let s = setup();
  let id = await mk(s.store);
  await s.att.add(id, [file("a")]);
  const off = createAttachments({ folder: s.folder, store: s.store, isOnline: () => false, isLinked: async () => true });
  await assert.rejects(off.deleteSnippet(id), (e) => e.code === "OFFLINE");
  const un = createAttachments({ folder: s.folder, store: s.store, isOnline: () => true, isLinked: async () => false });
  await assert.rejects(un.deleteSnippet(id), (e) => e.code === "NOT_LINKED");
  assert.ok(await s.store.get(id));
  await un.deleteSnippet(id, { unlinkedOk: true });
  assert.equal(await s.store.get(id), undefined);
  assert.equal(s.calls.filter((c) => c[0] === "removeAttachments").length, 0);
});

test("deleteSnippet without attachments skips Dropbox, even offline", async () => {
  const { att, store, calls, folder } = setup({ online: false });
  const id = await mk(store);
  await att.deleteSnippet(id);
  assert.deepEqual(calls.map((c) => c[0]), ["store.remove"]);
  assert.equal(await store.get(id), undefined);
});

test("manifest write fails once: MANIFEST_FAILED, file cleaned up, next file proceeds", async () => {
  const { att, store, calls, fail, folder } = setup();
  const id = await mk(store);
  folder.remote[id] = await store.get(id);
  fail.writeOnce = true;
  const r = await att.add(id, [file("a"), file("b")]);
  assert.deepEqual(r.failed, [{ name: "a", code: "MANIFEST_FAILED" }]);
  assert.deepEqual(names(r.added), ["b"]);
  assert.ok(calls.some((c) => c[0] === "removeAttachment" && c[2] === "a"));
  assert.deepEqual(names((await store.get(id)).attachments), ["b"]);
});

test("manifest write fails and cleanup fails too: no throw, store unchanged", async () => {
  const { att, store, fail, folder } = setup();
  const id = await mk(store);
  folder.remote[id] = await store.get(id);
  fail.write = true;
  fail.removeAtt = true;
  const r = await att.add(id, [file("a")]);
  assert.deepEqual(r.failed, [{ name: "a", code: "MANIFEST_FAILED" }]);
  assert.deepEqual((await store.get(id)).attachments, []);
});

test("remove is case-insensitive on the entry name", async () => {
  const { att, store } = setup();
  const id = await mk(store);
  await att.add(id, [file("A.pdf")]);
  await att.remove(id, "a.PDF");
  assert.deepEqual((await store.get(id)).attachments, []);
});

test("deleteSnippet waits for an in-flight add", async () => {
  const { att, store, folder, calls } = setup();
  const id = await mk(store);
  let release;
  const gate = new Promise((r) => { release = r; });
  const up = folder.uploadAttachment;
  folder.uploadAttachment = async (...a) => { await gate; return up(...a); };
  const addP = att.add(id, [file("a")]);
  const delP = att.deleteSnippet(id);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(calls.some((c) => c[0] === "removeAttachments"), false);
  release();
  await Promise.all([addP, delP]);
  const order = calls.map((c) => c[0]);
  assert.ok(order.indexOf("upload") < order.indexOf("removeAttachments"));
  assert.equal(await store.get(id), undefined);
});
