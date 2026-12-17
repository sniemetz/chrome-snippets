import { test } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { fakeDropbox } from "./helpers/fake-dropbox.js";
import { openDb, createArea } from "../pwa/js/idb.js";
import { createData } from "../pwa/js/data.js";
import { createSession } from "../pwa/js/session.js";
import { DropboxAuthError } from "../extension/lib/dropbox-auth.js";

const REDIRECT = "https://x.example/app/";
const sn = (id) => ({ id, name: id, content: "c", tags: [], type: "text", created: 1, modified: 2 });

async function setup() {
  const dbx = fakeDropbox();
  const tokenCalls = [];
  const behaviour = { exchange: "ok", refresh: "ok", revoked: 0 };
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    const reply = (status, body) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
    if (u.pathname === "/oauth2/token") {
      const body = Object.fromEntries(new URLSearchParams(init.body));
      tokenCalls.push(body);
      if (body.grant_type === "authorization_code") {
        if (behaviour.exchange === "network") throw new TypeError("Failed to fetch");
        if (behaviour.exchange === "bad") return reply(400, { error: "invalid_grant" });
        return reply(200, { access_token: dbx.currentToken(), refresh_token: "R1", expires_in: 14400 });
      }
      if (behaviour.refresh === "invalid") return reply(400, { error: "invalid_grant" });
      return reply(200, { access_token: dbx.currentToken(), expires_in: 14400 });
    }
    if (u.pathname === "/2/auth/token/revoke") { behaviour.revoked++; return reply(200, {}); }
    return dbx.fetch(url, init);
  };
  const idb = await openDb(new IDBFactory());
  const area = createArea(idb);
  const data = createData(area);
  const db = {
    putMany: (list) => area.set({ meta: list.map((x) => ({ id: x.id, name: x.name, tags: x.tags, type: x.type, preview: "", created: x.created, modified: x.modified })), ...Object.fromEntries(list.map((x) => [`c:${x.id}`, x.content])) }),
    all: async () => (await area.get("meta")).meta ?? [],
  };
  const session = createSession({ fetch, area, appKey: "KEY", redirectUri: REDIRECT, wipeCache: data.wipeCache, clearAll: data.clearAll });
  const begin = async () => {
    const url = new URL(await session.begin());
    return { url, state: url.searchParams.get("state") };
  };
  return { session, area, db, data, dbx, tokenCalls, behaviour, begin, fetch, idb };
}

test("begin builds a redirect authorize URL with state; complete signs in and stores the account", async () => {
  const { session, area, tokenCalls, begin } = await setup();
  assert.equal(await session.status(), "signed-out");
  const { url, state } = await begin();
  assert.equal(url.searchParams.get("client_id"), "KEY");
  assert.equal(url.searchParams.get("redirect_uri"), REDIRECT);
  assert.ok(state && state.length >= 16);
  assert.deepEqual(await session.complete("CODE", state), { id: "dbid:AAA", name: "Ada" });
  assert.equal(tokenCalls[0].code, "CODE");
  assert.equal(tokenCalls[0].redirect_uri, REDIRECT);
  assert.ok(tokenCalls[0].code_verifier);
  assert.equal(await session.status(), "ok");
  assert.deepEqual(await session.account(), { id: "dbid:AAA", name: "Ada" });
  assert.equal((await area.get("dropboxAuth")).dropboxAuth.refresh, "R1");
  assert.equal((await area.get("pwaState")).pwaState, undefined);
});

test("a missing or wrong state is rejected before any token request, and the sign-in is dropped", async () => {
  const { session, tokenCalls, begin } = await setup();
  const { state } = await begin();
  await assert.rejects(session.complete("CODE", "other"));
  await assert.rejects(session.complete("CODE", undefined));
  assert.equal(tokenCalls.length, 0);
  await assert.rejects(session.complete("CODE", state), /expired|start/i);
  assert.equal(await session.status(), "signed-out");
});

test("complete without a started sign-in is rejected", async () => {
  const { session, tokenCalls } = await setup();
  await assert.rejects(session.complete("CODE", "x"));
  assert.equal(tokenCalls.length, 0);
});

test("a network failure keeps the pending sign-in so complete can be retried", async () => {
  const { session, behaviour, begin } = await setup();
  const { state } = await begin();
  behaviour.exchange = "network";
  await assert.rejects(session.complete("CODE", state), (e) => e.network === true);
  behaviour.exchange = "ok";
  assert.equal((await session.complete("CODE", state)).id, "dbid:AAA");
});

test("Dropbox rejecting the code drops the pending sign-in", async () => {
  const { session, behaviour, begin } = await setup();
  const { state } = await begin();
  behaviour.exchange = "bad";
  await assert.rejects(session.complete("CODE", state));
  behaviour.exchange = "ok";
  await assert.rejects(session.complete("CODE", state));
  assert.equal(await session.status(), "signed-out");
});

test("signOut revokes and wipes tokens, cache, sync records, account and pending state", async () => {
  const { session, area, db, behaviour, begin } = await setup();
  const { state } = await begin();
  await session.complete("CODE", state);
  await db.putMany([sn("a")]);
  await area.set({ sync: { linked: true, lastSync: 5 } });
  await session.signOut();
  assert.equal(behaviour.revoked, 1);
  assert.deepEqual(await area.get(null), {});
  assert.deepEqual(await db.all(), []);
  assert.equal(await session.status(), "signed-out");
  assert.equal(await session.account(), null);
});

test("a revoked refresh token gives status reauth and keeps the cache readable", async () => {
  const { session, area, db, behaviour, begin } = await setup();
  const { state } = await begin();
  await session.complete("CODE", state);
  await db.putMany([sn("a")]);
  const st = (await area.get("dropboxAuth")).dropboxAuth;
  await area.set({ dropboxAuth: { ...st, expiresAt: 0 } });
  behaviour.refresh = "invalid";
  await assert.rejects(session.folder.list(), (e) => e instanceof DropboxAuthError || e.name === "DropboxAuthError");
  assert.equal(await session.status(), "reauth");
  assert.equal((await db.all()).length, 1);
});

test("signing in again as a different account wipes the previous account's cache and sync records", async () => {
  const { session, area, db, dbx, begin } = await setup();
  await session.complete("CODE", (await begin()).state);
  await db.putMany([sn("a")]);
  await area.set({ sync: { linked: true, lastSync: 5 } });
  dbx.account = { account_id: "dbid:BBB", name: { display_name: "Bob" }, email: "bob@example.com" };
  assert.deepEqual(await session.complete("CODE2", (await begin()).state), { id: "dbid:BBB", name: "Bob" });
  assert.deepEqual(await db.all(), []);
  assert.equal((await area.get("sync")).sync, undefined);
  assert.deepEqual(await session.account(), { id: "dbid:BBB", name: "Bob" });
});

test("signing in again as the same account keeps the cache", async () => {
  const { session, area, db, begin } = await setup();
  await session.complete("CODE", (await begin()).state);
  await db.putMany([sn("a")]);
  await area.set({ sync: { linked: true, lastSync: 5 } });
  await session.complete("CODE2", (await begin()).state);
  assert.equal((await db.all()).length, 1);
  assert.ok((await area.get("sync")).sync);
});

test("when the account cannot be identified after sign-in, the cache is wiped rather than trusted", async () => {
  const { session, db, dbx, begin } = await setup();
  await session.complete("CODE", (await begin()).state);
  await db.putMany([sn("a")]);
  dbx.failNext(500);
  dbx.failNext(500);
  await session.complete("CODE2", (await begin()).state);
  assert.deepEqual(await db.all(), []);
});

test("if wiping the old cache fails, the new sign-in is not left linked (fail closed)", async () => {
  const { fetch, area, db, dbx, begin, session } = await setup();
  await session.complete("CODE", (await begin()).state);
  await db.putMany([sn("a")]);
  dbx.account = { account_id: "dbid:BBB", name: { display_name: "Bob" }, email: "bob@example.com" }; // a different account, so a wipe is needed
  const broken = createSession({ fetch, area, appKey: "KEY", redirectUri: REDIRECT, wipeCache: async () => { throw new Error("idb failed"); }, clearAll: async () => {} });
  const url = new URL(await broken.begin());
  await assert.rejects(broken.complete("CODE2", url.searchParams.get("state")), /idb failed/);
  assert.equal((await area.get("dropboxAuth")).dropboxAuth, undefined);
  assert.equal(await session.status(), "signed-out");
});

test("a sign-in interrupted before the account check is finished wipes the cache at the next status()", async () => {
  const { session, area, db, begin } = await setup();
  await session.complete("CODE", (await begin()).state);
  await db.putMany([sn("a")]);
  await area.set({ sync: { linked: true, lastSync: 5 }, sessionUnverified: true }); // as left by a crash after the tokens were stored
  assert.equal(await session.status(), "ok");
  assert.deepEqual(await db.all(), []);
  assert.deepEqual(await area.get(["sync", "sessionUnverified"]), {});
});

test("a failed or rejected sign-in attempt does not leave the unverified marker behind", async () => {
  const { session, area, db, behaviour, begin } = await setup();
  await session.complete("CODE", (await begin()).state);
  await db.putMany([sn("a")]);
  behaviour.exchange = "bad";
  await assert.rejects(session.complete("CODE2", (await begin()).state));
  assert.equal((await area.get("sessionUnverified")).sessionUnverified, undefined);
  assert.equal(await session.status(), "ok");
  assert.equal((await db.all()).length, 1);
});
