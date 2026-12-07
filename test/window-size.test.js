import { test } from "node:test";
import assert from "node:assert/strict";
import { maximizedBounds, createMaximizer } from "../extension/lib/window-size.js";

const screen = { availLeft: 0, availTop: 0, availWidth: 1920, availHeight: 1080 };
const win = { id: 7, left: 100, top: 90, width: 600, height: 445, state: "normal" };

test("maximizedBounds: 1024 x 800, centred", () => {
  assert.deepEqual(maximizedBounds(win, screen), { left: 448, top: 140, width: 1024, height: 800 });
});
test("maximizedBounds is limited by a small screen", () => {
  assert.deepEqual(maximizedBounds(win, { availLeft: 0, availTop: 0, availWidth: 900, availHeight: 700 }), { left: 0, top: 0, width: 900, height: 700 });
});
test("maximizedBounds does not shrink a dimension that is already larger", () => {
  assert.deepEqual(maximizedBounds({ ...win, width: 1300 }, screen), { left: 310, top: 140, width: 1300, height: 800 });
});
test("maximizedBounds respects the screen offset (second monitor)", () => {
  assert.deepEqual(maximizedBounds(win, { ...screen, availLeft: 1920, availTop: 30 }), { left: 2368, top: 170, width: 1024, height: 800 });
});

function fakeWindows({ current = win, failUpdate = false } = {}) {
  const calls = [];
  return {
    calls,
    getCurrent: async () => ({ ...current }),
    update: async (id, info) => { calls.push([id, info]); if (failUpdate) throw new Error("no"); },
  };
}

test("toggle maximizes, a second toggle restores the saved bounds", async () => {
  const windows = fakeWindows();
  const m = createMaximizer({ windows, screen });
  assert.equal(await m.toggle(), true);
  assert.equal(m.active, true);
  assert.deepEqual(windows.calls[0], [7, { state: "normal", left: 448, top: 140, width: 1024, height: 800 }]);
  assert.equal(await m.toggle(), false);
  assert.equal(m.active, false);
  assert.deepEqual(windows.calls[1], [7, { left: 100, top: 90, width: 600, height: 445 }]);
});
test("restore does nothing when not maximized", async () => {
  const windows = fakeWindows();
  await createMaximizer({ windows, screen }).restore();
  assert.deepEqual(windows.calls, []);
});
test("a failing update leaves the maximizer inactive and does not throw", async () => {
  const m = createMaximizer({ windows: fakeWindows({ failUpdate: true }), screen });
  assert.equal(await m.toggle(), false);
  assert.equal(m.active, false);
});
test("an OS-maximized or fullscreen window is left alone", async () => {
  for (const state of ["maximized", "fullscreen"]) {
    const windows = fakeWindows({ current: { ...win, state } });
    assert.equal(await createMaximizer({ windows, screen }).toggle(), false);
    assert.deepEqual(windows.calls, []);
  }
});
