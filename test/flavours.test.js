import { test } from "node:test";
import assert from "node:assert/strict";
import { flavours } from "../extension/lib/flavours.js";

test("text has only a plain flavour", () => {
  assert.deepEqual(flavours("text", "x"), { plain: "x", html: null });
  assert.deepEqual(flavours(undefined, "x"), { plain: "x", html: null });
});
test("html gives the code as both flavours", () => {
  assert.deepEqual(flavours("html", "<b>x</b>"), { plain: "<b>x</b>", html: "<b>x</b>" });
});
test("rich gives sanitized html and derived plain", () => {
  assert.deepEqual(flavours("rich", "<script>1</script><b>x</b>"), { plain: "x", html: "<p><b>x</b></p>" });
});
