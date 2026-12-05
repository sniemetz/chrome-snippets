import { test } from "node:test";
import assert from "node:assert/strict";
import { extractFragment, capturePaste } from "../extension/lib/html-capture.js";

test("extractFragment takes what is between the fragment markers", () => {
  assert.equal(extractFragment("<html><body><!--StartFragment--><b>x</b><!--EndFragment--></body></html>"), "<b>x</b>");
});
test("extractFragment takes the body inner HTML when wrapped without markers", () => {
  assert.equal(extractFragment("<html><head></head><body><p>a</p></body></html>"), "<p>a</p>");
});
test("extractFragment leaves bare HTML and empty input unchanged", () => {
  assert.equal(extractFragment("<b>x</b>"), "<b>x</b>");
  assert.equal(extractFragment(""), "");
});
test("extractFragment: markers win over the body", () => {
  assert.equal(extractFragment("<body>a<!--StartFragment-->b<!--EndFragment-->c</body>"), "b");
});
test("capturePaste returns the fragment when HTML is present", () => {
  assert.deepEqual(capturePaste({ html: "<b>x</b>", text: "x" }), { html: "<b>x</b>" });
});
test("capturePaste is null without usable HTML", () => {
  assert.equal(capturePaste({ html: "", text: "x" }), null);
  assert.equal(capturePaste({ text: "x" }), null);
  assert.equal(capturePaste({ html: "<html><body>  \n </body></html>" }), null);
});

import { richInsert } from "../extension/lib/html-capture.js";
test("richInsert: sanitized html when there is html; plain text when the html sanitizes to nothing; null without html", () => {
  assert.deepEqual(richInsert({ html: "<!--StartFragment--><b onclick=x>a</b><!--EndFragment-->", text: "a" }), { html: "<p><b>a</b></p>" });
  assert.deepEqual(richInsert({ html: "<script>1</script><img src=x onerror=y>", text: "plain" }), { text: "plain" });
  assert.deepEqual(richInsert({ html: "<script>1</script>" }), { text: "" });
  assert.equal(richInsert({ html: "", text: "t" }), null);
  assert.equal(richInsert({ text: "t" }), null);
});
