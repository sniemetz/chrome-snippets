import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../extension/popup/popup.html", import.meta.url), "utf8");

// A <label> forwards clicks to its first labelable descendant, and the chip "x" buttons are labelable:
// a label around the chips turns any click in the tag field into "remove the first tag".
test("the tag chips are not inside a <label>", () => {
  const labels = html.match(/<label\b[\s\S]*?<\/label>/g) ?? [];
  assert.ok(labels.length > 0);
  for (const l of labels) assert.ok(!l.includes('id="chips"'), l);
});

test("the tag input still has a label", () => {
  assert.match(html, /<label for="tagInput"/);
});
