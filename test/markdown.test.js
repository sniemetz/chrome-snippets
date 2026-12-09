import { test } from "node:test";
import assert from "node:assert/strict";
import { markdownToHtml } from "../extension/lib/markdown.js";

test("heading", () => assert.match(markdownToHtml("# T"), /<h1>T<\/h1>/));
test("strikethrough", () => assert.match(markdownToHtml("~~x~~"), /<del>x<\/del>/));
test("GFM table", () => assert.match(markdownToHtml("| a | b |\n| - | - |\n| 1 | 2 |"), /<table>/));
test("task list item has a checkbox", () => assert.match(markdownToHtml("- [ ] a"), /type="checkbox"/));
test("raw inline HTML passes through", () => assert.match(markdownToHtml("<u>x</u>"), /<u>x<\/u>/));
test("javascript: link is kept (no sanitizer for Markdown)", () => assert.match(markdownToHtml("[a](javascript:alert(1))"), /href="javascript:alert\(1\)"/));
test("image", () => assert.match(markdownToHtml("![alt](https://x/y.png)"), /<img src="https:\/\/x\/y\.png" alt="alt"/));
test("empty string", () => assert.equal(markdownToHtml(""), ""));
