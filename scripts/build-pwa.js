// Assembles the PWA site: node scripts/build-pwa.js  ->  dist-pwa/
// pwa/lib is a symlink to extension/lib (one copy of the shared modules); the site gets real files, allowlisted.
import { cp, mkdir, rm, readdir } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Import closure of the PWA modules (extension/lib file names). test/pwa-build.test.js checks it is closed.
export const SHARED = [
  "dropbox.js", "dropbox-auth.js", "dropbox-pending.js", "snippet-file.js", "snippet-type.js", "tags.js",
  "filter.js", "plain-text.js", "plain.js", "sanitize.js", "entities.js", "flavours.js", "markdown.js",
  "clipboard.js", "vendor/markdown.js",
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
  return { files: await listFiles(outDir) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { files } = await buildPwa();
  console.log(`dist-pwa: ${files.length} files`);
}
