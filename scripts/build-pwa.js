// Assembles the PWA site: node scripts/build-pwa.js  ->  dist-pwa/
// pwa/lib is a symlink to extension/lib (one copy of the shared modules); the site gets real files, allowlisted.
import { cp, mkdir, rm, readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Import closure of the PWA modules (extension/lib file names). test/pwa-build.test.js checks it is closed.
export const SHARED = [
  "dropbox.js", "dropbox-auth.js", "dropbox-pending.js", "snippet-file.js", "attachments.js", "attachments-model.js", "snippet-lock.js", "snippet-type.js", "tags.js",
  "filter.js", "plain-text.js", "plain.js", "sanitize.js", "entities.js", "flavours.js", "markdown.js",
  "clipboard.js", "vendor/markdown.js",
  // milestone 2: store, sync engine, editors
  "store.js", "sync-engine.js", "sync-plan.js", "name-clash.js", "sync-state.js", "dirty.js", "editor-ui.js", "editor-sync.js",
  "type-convert.js", "md-edit.js", "html-edit.js", "syntax-toolbar.js", "md-toolbar.js", "html-toolbar.js",
  // milestone 3: rich editor
  "rich-editor.js", "html-capture.js",
];

const here = dirname(fileURLToPath(import.meta.url));

async function listFiles(dir, base = dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listFiles(p, base)));
    else out.push(p.slice(base.length + 1).split("\\").join("/"));
  }
  return out.sort();
}

// Cache name suffix: a hash over file paths and bytes, independent of order.
export function computeVersion(entries) {
  const h = createHash("sha256");
  for (const e of [...entries].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    h.update(e.path).update("\0").update(e.bytes).update("\0");
  }
  return h.digest("hex").slice(0, 10);
}

// Writes the cache name and precache list into the built sw.js (the two marked lines).
async function injectServiceWorker(outDir, files) {
  const shell = files.filter((f) => f !== "sw.js" && !f.startsWith("spike/"));
  const entries = await Promise.all(shell.map(async (path) => ({ path, bytes: await readFile(join(outDir, path)) })));
  const file = join(outDir, "sw.js");
  const src = (await readFile(file, "utf8"))
    .replace(/^const CACHE = .*$/m, `const CACHE = ${JSON.stringify(`snippets-${computeVersion(entries)}`)};`)
    .replace(/^const PRECACHE = .*$/m, `const PRECACHE = ${JSON.stringify(["./", ...shell])};`);
  await writeFile(file, src);
}

export async function buildPwa({ root = resolve(here, ".."), outDir = join(root, "dist-pwa") } = {}) {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  await cp(join(root, "pwa"), outDir, {
    recursive: true,
    filter: (src) => src !== join(root, "pwa", "lib"), // the symlink is replaced by real files below
  });
  for (const name of SHARED) {
    await mkdir(dirname(join(outDir, "lib", name)), { recursive: true });
    await cp(join(root, "extension", "lib", name), join(outDir, "lib", name));
  }
  const files = await listFiles(outDir);
  if (files.includes("sw.js")) await injectServiceWorker(outDir, files);
  return { files };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { files } = await buildPwa();
  console.log(`dist-pwa: ${files.length} files`);
}
