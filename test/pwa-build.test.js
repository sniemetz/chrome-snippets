import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, lstat, readdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { buildPwa, SHARED, computeVersion } from "../scripts/build-pwa.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const build = async () => {
  const outDir = await mkdtemp(join(tmpdir(), "pwa-"));
  const res = await buildPwa({ root, outDir });
  return { outDir, res };
};
const walk = async (dir) => {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
};

test("buildPwa writes index.html and every shared module as real files", async () => {
  const { outDir, res } = await build();
  assert.ok(res.files.includes("index.html"));
  for (const name of SHARED) {
    assert.ok(res.files.includes(`lib/${name}`), name);
    assert.ok(!(await lstat(join(outDir, "lib", name))).isSymbolicLink(), name);
  }
});

test("every relative import in the built site resolves inside the site", async () => {
  const { outDir } = await build();
  const re = /(?:from\s*|import\s*\(\s*|import\s+)["'](\.{1,2}\/[^"']+)["']/g;
  for (const file of (await walk(outDir)).filter((f) => f.endsWith(".js"))) {
    const src = await readFile(file, "utf8");
    for (const m of src.matchAll(re)) {
      const target = resolve(dirname(file), m[1]);
      assert.ok(relative(outDir, target) && !relative(outDir, target).startsWith(".."), `${file}: ${m[1]} leaves the site`);
      await stat(target).catch(() => assert.fail(`${relative(outDir, file)}: missing ${m[1]}`));
    }
  }
});

test("only allowlisted extension modules are copied", async () => {
  const { outDir } = await build();
  const libFiles = (await walk(join(outDir, "lib"))).map((f) => relative(join(outDir, "lib"), f)).sort();
  assert.deepEqual(libFiles, [...SHARED].sort());
  assert.ok(!libFiles.includes("overlay.js"));
});

const precacheOf = (src) => JSON.parse(/^const PRECACHE = (\[.*\]);/m.exec(src)[1]);
const cacheNameOf = (src) => /^const CACHE = "([^"]+)";/m.exec(src)[1];

test("built sw.js has a hashed cache name and precaches the shell, not itself or the spike", async () => {
  const { outDir, res } = await build();
  const src = await readFile(join(outDir, "sw.js"), "utf8");
  assert.match(cacheNameOf(src), /^snippets-[0-9a-f]{10}$/);
  const list = precacheOf(src);
  for (const want of ["./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "lib/dropbox.js", "lib/attachments.js", "lib/attachments-model.js", "lib/snippet-lock.js", "js/attachments-view.js", "js/idb.js", "js/data.js", "js/sync.js"]) {
    assert.ok(list.includes(want), want);
  }
  assert.ok(!list.includes("sw.js"));
  assert.ok(!list.some((f) => f.startsWith("spike/")));
  for (const f of list) if (f !== "./") assert.ok(res.files.includes(f), `precache lists missing file ${f}`);
});

test("computeVersion is stable for the same files and changes when one byte changes", () => {
  const files = [{ path: "a.js", bytes: Buffer.from("one") }, { path: "b.js", bytes: Buffer.from("two") }];
  assert.equal(computeVersion(files), computeVersion([...files].reverse()));
  assert.notEqual(computeVersion(files), computeVersion([files[0], { path: "b.js", bytes: Buffer.from("twp") }]));
  assert.notEqual(computeVersion(files), computeVersion([files[0], { path: "c.js", bytes: Buffer.from("two") }]));
});

test("manifest: standalone, relative start_url and scope, icons exist", async () => {
  const { outDir, res } = await build();
  const m = JSON.parse(await readFile(join(outDir, "manifest.webmanifest"), "utf8"));
  assert.equal(m.display, "standalone");
  assert.equal(m.start_url, "./");
  assert.equal(m.scope, "./");
  assert.ok(m.icons.some((i) => i.sizes === "192x192"));
  assert.ok(m.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable"));
  for (const i of m.icons) assert.ok(res.files.includes(i.src), i.src);
});

async function loadSw({ precache = ["./", "index.html"], match = async () => undefined, keys = [], status = 200 } = {}) {
  const src = (await readFile(join(root, "pwa", "sw.js"), "utf8")).replace(/^const PRECACHE = .*$/m, `const PRECACHE = ${JSON.stringify(precache)};`).replace(/^const CACHE = .*$/m, 'const CACHE = "snippets-new";');
  const handlers = {}, calls = { put: [], deleted: [], matchArgs: null, skip: 0, claim: 0, fetched: [] };
  const caches = {
    open: async () => ({ put: async (url, res) => { calls.put.push([url, res.body]); } }),
    keys: async () => keys,
    delete: async (k) => { calls.deleted.push(k); return true; },
    match: async (...a) => { calls.matchArgs = a; return match(...a); },
  };
  const self = {
    location: { origin: "https://sniemetz.github.io" },
    addEventListener: (t, h) => { handlers[t] = h; },
    skipWaiting: () => { calls.skip++; },
    clients: { claim: async () => { calls.claim++; } },
  };
  class Request { constructor(url, init = {}) { this.url = url; this.cache = init.cache; } }
  const fetch = async (r) => { calls.fetched.push({ url: r.url, cache: r.cache }); return status === 200 ? { ok: true, status, body: "network" } : { ok: false, status }; };
  vm.runInNewContext(src, { self, caches, URL, Request, fetch });
  const waited = [];
  const fire = async (type, event) => { await handlers[type]({ ...event, waitUntil: (p) => waited.push(p), respondWith: (p) => { event.responded = p; } }); await Promise.all(waited); return event; };
  return { fire, calls };
}
const plain = (v) => JSON.parse(JSON.stringify(v)); // values built inside the vm realm have another prototype
const req = (url, method = "GET") => ({ url, method });

test("sw: install precaches the list and does not skip waiting; SKIP_WAITING message does", async () => {
  const { fire, calls } = await loadSw({ precache: ["./", "index.html", "js/app.js"] });
  await fire("install", {});
  assert.deepEqual(plain(calls.put.map((p) => p[0])), ["./", "index.html", "js/app.js"]);
  assert.deepEqual(plain(calls.fetched.map((f) => f.cache)), ["reload", "reload", "reload"]); // never the browser's HTTP cache
  assert.equal(calls.skip, 0);
  await fire("message", { data: "other" });
  assert.equal(calls.skip, 0);
  await fire("message", { data: "SKIP_WAITING" });
  assert.equal(calls.skip, 1);
});

test("sw: a failed precache fetch fails the install, so the old version stays in charge", async () => {
  const { fire } = await loadSw({ status: 404 });
  await assert.rejects(fire("install", {}), /precache failed/);
});

test("sw: activate deletes only our own old caches (other sites on the origin keep theirs) and claims clients", async () => {
  const { fire, calls } = await loadSw({ keys: ["snippets-old", "snippets-new", "other"] });
  await fire("activate", {});
  assert.deepEqual(calls.deleted, ["snippets-old"]);
  assert.equal(calls.claim, 1);
});

test("sw: same-origin GET with a query is served from cache ignoring the search part, else from the network", async () => {
  const hit = await loadSw({ match: async () => "cached" });
  const e1 = await hit.fire("fetch", { request: req("https://sniemetz.github.io/chrome-snippets/?code=X&state=Y") });
  assert.equal(await e1.responded, "cached");
  assert.deepEqual(plain(hit.calls.matchArgs[1]), { ignoreSearch: true });
  const miss = await loadSw();
  const e2 = await miss.fire("fetch", { request: req("https://sniemetz.github.io/chrome-snippets/other.js") });
  assert.equal((await e2.responded).body, "network");
});

test("sw: cross-origin requests (Dropbox) and non-GET requests are left alone", async () => {
  const { fire } = await loadSw({ match: async () => "cached" });
  const a = await fire("fetch", { request: req("https://api.dropboxapi.com/2/files/list_folder", "POST") });
  const b = await fire("fetch", { request: req("https://api.dropboxapi.com/oauth2/token") });
  const c = await fire("fetch", { request: req("https://sniemetz.github.io/chrome-snippets/x", "POST") });
  assert.equal(a.responded, undefined);
  assert.equal(b.responded, undefined);
  assert.equal(c.responded, undefined);
});
