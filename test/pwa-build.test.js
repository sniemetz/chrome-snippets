import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, lstat, readdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPwa, SHARED } from "../scripts/build-pwa.js";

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
