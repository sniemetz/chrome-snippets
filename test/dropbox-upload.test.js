import { test } from "node:test";
import assert from "node:assert/strict";
import { createDropbox, ATTACHMENT_CHUNK, MAX_RESYNCS } from "../extension/lib/dropbox.js";
import { fakeDropbox } from "./helpers/fake-dropbox.js";

const MiB = 1024 * 1024;
const SID = "11111111-1111-4111-8111-111111111111";
function setup() {
  const fake = fakeDropbox();
  const auth = { accessToken: async () => fake.currentToken(), hasLink: async () => true };
  const dbx = createDropbox({ fetch: fake.fetch, auth, sleep: async () => {} });
  return { fake, dbx };
}
const file = (size, name = "x.txt") => Object.assign(new Blob([new Uint8Array(size)]), { name });
const urls = (fake) => fake.calls.map((c) => new URL(c.url).pathname.replace("/2/files/", ""));
const stored = (fake, name) => fake.files.get(`/attachments/${SID}/${name}`);

test("chunk constant", () => assert.equal(ATTACHMENT_CHUNK, 8 * MiB));

test("100 bytes: one upload call", async () => {
  const { fake, dbx } = setup();
  const r = await dbx.uploadAttachment(SID, file(100));
  assert.deepEqual(urls(fake), ["upload"]);
  assert.equal(r.name, "x.txt");
  assert.equal(r.size, 100);
  assert.ok(r.id);
  assert.equal(fake.calls[0].arg.autorename, true);
  assert.equal(fake.calls[0].arg.mode, "add");
});

test("zero-byte file uploads", async () => {
  const { fake, dbx } = setup();
  const r = await dbx.uploadAttachment(SID, file(0));
  assert.equal(r.size, 0);
  assert.equal(stored(fake, "x.txt").size, 0);
});

test("exactly 8 MiB: single call", async () => {
  const { fake, dbx } = setup();
  await dbx.uploadAttachment(SID, file(8 * MiB));
  assert.deepEqual(urls(fake), ["upload"]);
  assert.equal(stored(fake, "x.txt").size, 8 * MiB);
});

test("8 MiB + 1: start + finish, last chunk 1 byte", async () => {
  const { fake, dbx } = setup();
  const r = await dbx.uploadAttachment(SID, file(8 * MiB + 1));
  assert.deepEqual(urls(fake), ["upload_session/start", "upload_session/finish"]);
  assert.equal(fake.calls[1].body.size, 1);
  assert.equal(fake.calls[1].arg.cursor.offset, 8 * MiB);
  assert.deepEqual(fake.calls[1].arg.commit, { path: `/attachments/${SID}/x.txt`, mode: "add", autorename: true, mute: true });
  assert.equal(r.size, 8 * MiB + 1);
  assert.equal(stored(fake, "x.txt").size, 8 * MiB + 1);
});

test("20 MiB: start + append + finish, progress monotonic to total", async () => {
  const { fake, dbx } = setup();
  const seen = [];
  const r = await dbx.uploadAttachment(SID, file(20 * MiB), { onProgress: (a, b) => seen.push([a, b]) });
  assert.deepEqual(urls(fake), ["upload_session/start", "upload_session/append_v2", "upload_session/finish"]);
  assert.deepEqual(seen.at(-1), [20 * MiB, 20 * MiB]);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i][0] >= seen[i - 1][0]);
  assert.equal(r.size, 20 * MiB);
  assert.equal(stored(fake, "x.txt").size, 20 * MiB);
});

test("same name twice autorenames", async () => {
  const { dbx } = setup();
  await dbx.uploadAttachment(SID, file(5));
  const r = await dbx.uploadAttachment(SID, file(5));
  assert.equal(r.name, "x (1).txt");
});

test("incorrect_offset on append resyncs once and succeeds", async () => {
  const { fake, dbx } = setup();
  const orig = fake.fetch;
  let bumped = false;
  const f = async (url, init) => {
    if (!bumped && url.endsWith("append_v2")) { bumped = true; fake.sessions.get("sess1").offset += 0; init = { ...init, headers: { ...init.headers, "Dropbox-API-Arg": JSON.stringify({ ...JSON.parse(init.headers["Dropbox-API-Arg"]), cursor: { session_id: "sess1", offset: 5 } }) } }; }
    return orig(url, init);
  };
  const d2 = createDropbox({ fetch: f, auth: { accessToken: async () => fake.currentToken(), hasLink: async () => true }, sleep: async () => {} });
  const r = await d2.uploadAttachment(SID, file(20 * MiB));
  assert.equal(r.size, 20 * MiB);
  assert.equal(stored(fake, "x.txt").size, 20 * MiB);
});

test("second consecutive incorrect_offset rejects", async () => {
  const { fake, dbx } = setup();
  const orig = fake.fetch;
  const f = async (url, init) => {
    if (url.endsWith("append_v2")) init = { ...init, headers: { ...init.headers, "Dropbox-API-Arg": JSON.stringify({ ...JSON.parse(init.headers["Dropbox-API-Arg"]), cursor: { session_id: "sess1", offset: 5 } }) } };
    return orig(url, init);
  };
  const d2 = createDropbox({ fetch: f, auth: { accessToken: async () => fake.currentToken(), hasLink: async () => true }, sleep: async () => {} });
  await assert.rejects(d2.uploadAttachment(SID, file(20 * MiB)));
});

test("insufficient_space gives code NO_SPACE", async () => {
  const { fake, dbx } = setup();
  fake.insufficientSpace = true;
  await assert.rejects(dbx.uploadAttachment(SID, file(10)), (e) => e.code === "NO_SPACE");
  await assert.rejects(dbx.uploadAttachment(SID, file(10 * MiB)), (e) => e.code === "NO_SPACE");
});

test("aborted signal rejects with AbortError before the next chunk", async () => {
  const { fake, dbx } = setup();
  const ac = new AbortController();
  await assert.rejects(
    dbx.uploadAttachment(SID, file(20 * MiB), { signal: ac.signal, onProgress: () => ac.abort() }),
    (e) => e.name === "AbortError",
  );
  assert.deepEqual(urls(fake), ["upload_session/start"]);
});

test("already aborted signal sends nothing", async () => {
  const { fake, dbx } = setup();
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(dbx.uploadAttachment(SID, file(5), { signal: ac.signal }), (e) => e.name === "AbortError");
  assert.equal(fake.calls.length, 0);
});

test("unsafe snippet id or name rejected", async () => {
  const { dbx } = setup();
  await assert.rejects(dbx.uploadAttachment("../x", file(1)));
  await assert.rejects(dbx.uploadAttachment(SID, file(1, "a/b")));
});

test("server that always answers incorrect_offset: bounded, rejects with that error", async () => {
  const { fake } = setup();
  let n = 0;
  const f = async (url, init) => {
    if (url.endsWith("append_v2") || url.endsWith("finish")) {
      n++;
      return { ok: false, status: 409, headers: { get: () => null }, text: async () => JSON.stringify({ error: { ".tag": "incorrect_offset", correct_offset: 0 } }) };
    }
    return fake.fetch(url, init);
  };
  const d2 = createDropbox({ fetch: f, auth: { accessToken: async () => fake.currentToken(), hasLink: async () => true }, sleep: async () => {} });
  await assert.rejects(d2.uploadAttachment(SID, file(20 * MiB)), (e) => e.status === 409 && String(e.body).includes("incorrect_offset"));
  assert.ok(n <= 5 + 3, `requests: ${n}`);
});

test("resync to the offset just attempted: one retry, then rejects", async () => {
  const { fake } = setup();
  let n = 0;
  const f = async (url, init) => {
    if (url.endsWith("append_v2")) {
      n++;
      return { ok: false, status: 409, headers: { get: () => null }, text: async () => JSON.stringify({ error: { ".tag": "incorrect_offset", correct_offset: 8 * MiB } }) };
    }
    return fake.fetch(url, init);
  };
  const d2 = createDropbox({ fetch: f, auth: { accessToken: async () => fake.currentToken(), hasLink: async () => true }, sleep: async () => {} });
  await assert.rejects(d2.uploadAttachment(SID, file(20 * MiB)));
  assert.equal(n, 2);
});

test("alternating success / rewound incorrect_offset is capped by MAX_RESYNCS", async () => {
  const { fake } = setup();
  let appends = 0, total = 0;
  const f = async (url, init) => {
    total++;
    if (total > 100) throw new Error("runaway: resync loop is unbounded");
    if (url.endsWith("append_v2")) {
      appends++;
      if (appends % 2 === 0) {
        const off = JSON.parse(init.headers["Dropbox-API-Arg"]).cursor.offset;
        return { ok: false, status: 409, headers: { get: () => null }, text: async () => JSON.stringify({ error: { ".tag": "incorrect_offset", correct_offset: off - ATTACHMENT_CHUNK } }) };
      }
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => null, text: async () => "" };
    }
    return fake.fetch(url, init);
  };
  const d2 = createDropbox({ fetch: f, auth: { accessToken: async () => fake.currentToken(), hasLink: async () => true }, sleep: async () => {} });
  await assert.rejects(d2.uploadAttachment(SID, file(56 * MiB)), (e) => e.status === 409 && String(e.body).includes("incorrect_offset"));
  assert.ok(total <= 2 * (MAX_RESYNCS + 1) + 2, `requests: ${total}`);
});

for (const name of ["日本語.pdf", "résumé.pdf"]) {
  test(`non-ASCII name ${name}: every Dropbox-API-Arg header is pure ASCII and parses back`, async () => {
    const { fake } = setup();
    const headers = [];
    const f = async (url, init) => { headers.push(init.headers["Dropbox-API-Arg"]); return fake.fetch(url, init); };
    const dbx = createDropbox({ fetch: f, auth: { accessToken: async () => fake.currentToken(), hasLink: async () => true }, sleep: async () => {} });
    await dbx.uploadAttachment(SID, file(100, name));
    await dbx.uploadAttachment(SID, file(20 * MiB, name));
    assert.equal(headers.length, 4); // upload, start, append, finish
    for (const h of headers) assert.match(h, /^[\x00-\x7f]*$/);
    assert.equal(JSON.parse(headers[0]).path, `/attachments/${SID}/${name}`);
    assert.equal(JSON.parse(headers[3]).commit.path, `/attachments/${SID}/${name}`);
  });
}
