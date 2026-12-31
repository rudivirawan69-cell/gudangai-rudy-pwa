import { test } from "node:test";
import assert from "node:assert/strict";
import { parseJsonc } from "./parse-jsonc.mjs";

test("JSON murni tetap ter-parse", () => {
  assert.deepEqual(parseJsonc('{"a":1,"b":[2,3]}'), { a: 1, b: [2, 3] });
});
test("komentar baris di akhir properti", () => {
  const src = "{\n  \"name\":\"gudangai-rudy-pwa-69\",\n  \"preview_urls\":true, // comment\n  \"main\":\"worker.js\"\n}";
  assert.deepEqual(parseJsonc(src), { name:"gudangai-rudy-pwa-69", preview_urls:true, main:"worker.js" });
});
test("komentar blok", () => {
  assert.deepEqual(parseJsonc("{/* multi\nline */\"a\":1}"), { a:1 });
});
test("trailing comma objek dan array", () => {
  assert.deepEqual(parseJsonc('{ "a":[1,2,], "b":{"c":4,}, }'), { a:[1,2], b:{c:4} });
});
test("URL dan slash di dalam string", () => {
  assert.deepEqual(parseJsonc('{"url":"https://example.com/a","path":"a/*b*/c"}'), {
    url:"https://example.com/a", path:"a/*b*/c"
  });
});
test("escape di dalam string", () => {
  const src = String.raw\`{"q":"kutip \\" dan backslash \\\\\\\\","n":1}\`;
  assert.deepEqual(parseJsonc(src), { q:'kutip " dan backslash \\\\', n:1 });
});
test("koma di dalam string", () => {
  assert.deepEqual(parseJsonc('{ "s":"a,]", "t":"b,}" }'), { s:"a,]", t:"b,}" });
});
test("BOM di awal file", () => {
  assert.deepEqual(parseJsonc("\uFEFF" + '{"a":1}'), { a:1 });
});
test("JSON rusak tetap error", () => {
  assert.throws(() => parseJsonc('{"a": }'), SyntaxError);
});
test("komentar blok tidak ditutup", () => {
  assert.throws(() => parseJsonc('{"a":1 /* belum tutup'), SyntaxError);
});
test("input bukan string", () => {
  assert.throws(() => parseJsonc(null), TypeError);
});
