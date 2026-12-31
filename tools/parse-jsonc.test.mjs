import { test } from "node:test";
import assert from "node:assert/strict";
import { parseJsonc } from "./parse-jsonc.mjs";

test("JSON murni tetap ter-parse", () => {
  assert.deepEqual(parseJsonc('{"a":1,"b":[2,3]}'), { a: 1, b: [2, 3] });
});

test("komentar baris di akhir properti (kasus wrangler.jsonc)", () => {
  const src = `{
  "name": "gudangai-rudy-pwa-69",
  "preview_urls": true, // Enable workers.dev host
  "main": "worker.js"
}`;
  assert.deepEqual(parseJsonc(src), {
    name: "gudangai-rudy-pwa-69",
    preview_urls: true,
    main: "worker.js",
  });
});

test("komentar blok", () => {
  const src = `{
  /* blok
     multi-baris */
  "a": 1
}`;
  assert.deepEqual(parseJsonc(src), { a: 1 });
});

test("trailing comma di objek dan array", () => {
  const src = `{
  "a": [1, 2, 3,],
  "b": { "c": 4, },
}`;
  assert.deepEqual(parseJsonc(src), { a: [1, 2, 3], b: { c: 4 } });
});

test("URL di dalam string tidak terpotong oleh //", () => {
  const src = `{
  "url": "https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev/", // komentar asli
  "path": "a/*b*/c"
}`;
  assert.deepEqual(parseJsonc(src), {
    url: "https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev/",
    path: "a/*b*/c",
  });
});

test("escape di dalam string ditangani", () => {
  const src = `{ "q": "kutip \\" dan backslash \\\\", "n": 1 }`;
  assert.deepEqual(parseJsonc(src), { q: 'kutip " dan backslash \\', n: 1 });
});

test("koma di dalam string tidak dianggap trailing comma", () => {
  const src = `{ "s": "a,]", "t": "b,}" }`;
  assert.deepEqual(parseJsonc(src), { s: "a,]", t: "b,}" });
});

test("BOM di awal file ditangani", () => {
  const src = "\uFEFF" + '{"a":1}';
  assert.deepEqual(parseJsonc(src), { a: 1 });
});

test("JSON rusak tetap melempar error", () => {
  assert.throws(() => parseJsonc('{"a": }'), SyntaxError);
});

test("komentar blok yang tidak ditutup melempar error", () => {
  assert.throws(() => parseJsonc('{"a":1 /* belum tutup'), SyntaxError);
});

test("input bukan string melempar TypeError", () => {
  assert.throws(() => parseJsonc(null), TypeError);
});
