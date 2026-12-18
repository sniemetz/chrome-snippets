import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../extension/", import.meta.url);
const manifest = () => JSON.parse(readFileSync(new URL("manifest.json", root), "utf8"));

test("permissions are the six from the spec plus alarms, idle (sync)", () => {
  assert.deepEqual([...manifest().permissions].sort(), [
    "activeTab", "alarms", "clipboardWrite", "contextMenus", "idle", "scripting", "storage", "unlimitedStorage",
  ]);
});

test("only the two Dropbox host permissions and no content scripts", () => {
  assert.deepEqual(manifest().host_permissions, ["https://api.dropboxapi.com/*", "https://content.dropboxapi.com/*"]);
  assert.equal(manifest().content_scripts, undefined);
});

test("no key field", () => {
  assert.equal(manifest().key, undefined);
});

test("commands exist and have no default keys", () => {
  const { commands } = manifest();
  assert.ok(commands._execute_action);
  assert.ok(commands["open-palette"]);
  assert.equal(commands._execute_action.suggested_key, undefined);
  assert.equal(commands["open-palette"].suggested_key, undefined);
});

test("wiring: service worker module and popup", () => {
  const m = manifest();
  assert.equal(m.background.service_worker, "background/sw.js");
  assert.equal(m.background.type, "module");
  assert.equal(m.action.default_popup, "popup/popup.html");
});

for (const size of [16, 32, 48, 128]) {
  test(`icon${size}.png is a PNG of ${size}x${size}`, () => {
    const buf = readFileSync(new URL(`icons/icon${size}.png`, root));
    assert.deepEqual([...buf.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
    assert.equal(buf.readUInt32BE(16), size);
    assert.equal(buf.readUInt32BE(20), size);
  });
}

test("minimum Chrome is 102 or higher (chrome.storage.session)", () => {
  assert.ok(Number(manifest().minimum_chrome_version) >= 102);
});

test("optional host permissions for http(s) only; required hosts are Dropbox only", () => {
  const m = manifest();
  assert.ok(m.host_permissions.every((h) => h.includes("dropboxapi.com")));
  assert.deepEqual(m.optional_host_permissions, ["https://*/*", "http://*/*"]);
});

test("version is 1.7.1", () => {
  assert.equal(manifest().version, "1.7.1");
});
