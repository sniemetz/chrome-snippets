// IndexedDB layer: a chrome.storage-like key/value "area" (tokens, sync records, settings) and the snippet cache.
const KV = "kv";
const SNIPPETS = "snippets";

export function openDb(factory = globalThis.indexedDB, name = "snippets-pwa") {
  return new Promise((resolve, reject) => {
    const req = factory.open(name, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(KV);
      req.result.createObjectStore(SNIPPETS, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const wrap = (r) => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

// One transaction; resolves with fn's result once the transaction has committed.
function run(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([KV, SNIPPETS], mode);
    let out;
    Promise.resolve(fn(tx.objectStore(KV), tx.objectStore(SNIPPETS))).then((v) => { out = v; }, (e) => { reject(e); try { tx.abort(); } catch { /* already finished */ } });
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
  });
}

export function createArea(db) {
  return {
    get: (keys) => run(db, "readonly", async (kv) => {
      const out = {};
      if (keys == null) {
        const [ks, vs] = await Promise.all([wrap(kv.getAllKeys()), wrap(kv.getAll())]);
        ks.forEach((k, i) => { out[k] = vs[i]; });
        return out;
      }
      for (const k of [].concat(keys)) {
        const v = await wrap(kv.get(k));
        if (v !== undefined) out[k] = v;
      }
      return out;
    }),
    // Extra to the chrome.storage shape: all keys, without reading the values.
    keys: () => run(db, "readonly", (kv) => wrap(kv.getAllKeys())),
    set: (obj) => run(db, "readwrite", async (kv) => {
      await Promise.all(Object.entries(obj).map(([k, v]) => wrap(kv.put(v, k))));
    }),
    remove: (keys) => run(db, "readwrite", async (kv) => {
      await Promise.all([].concat(keys).map((k) => wrap(kv.delete(k))));
    }),
  };
}

export function createSnippetDb(db) {
  return {
    all: () => run(db, "readonly", (_, sn) => wrap(sn.getAll())),
    putMany: (snippets) => run(db, "readwrite", async (_, sn) => {
      await Promise.all(snippets.map((s) => wrap(sn.put(s))));
    }),
    removeMany: (ids) => run(db, "readwrite", async (_, sn) => {
      await Promise.all(ids.map((id) => wrap(sn.delete(id))));
    }),
    clear: () => run(db, "readwrite", (_, sn) => wrap(sn.clear()).then(() => undefined)),
  };
}
