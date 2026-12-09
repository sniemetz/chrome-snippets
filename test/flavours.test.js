import { test } from "node:test";
import assert from "node:assert/strict";
import { flavours } from "../extension/lib/flavours.js";

test("text has only a plain flavour", () => {
  assert.deepEqual(flavours("text", "x"), { plain: "x", html: null, code: null });
  assert.deepEqual(flavours(undefined, "x"), { plain: "x", html: null, code: null });
});
test("html gives the code as both flavours", () => {
  assert.deepEqual(flavours("html", "<b>x</b>"), { plain: "<b>x</b>", html: "<b>x</b>", code: "<b>x</b>" });
});
test("rich gives sanitized html and derived plain", () => {
  assert.deepEqual(flavours("rich", "<script>1</script><b>x</b>"), { plain: "x", html: "<p><b>x</b></p>", code: "<script>1</script><b>x</b>" });
});

test("rich flavours carry the stored HTML as code", () => {
  assert.equal(flavours("rich", "<b>x</b>").code, "<b>x</b>");
  assert.equal(flavours("html", "<b>x</b>").code, "<b>x</b>");
  assert.equal(flavours("text", "x").code, null);
});
test("md gives rendered html, the source as plain and as code", () => {
  assert.deepEqual(flavours("md", "# a"), { plain: "# a", html: "<h1>a</h1>", code: "# a" });
});
