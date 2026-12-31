#!/usr/bin/env node
/**
 * Validasi read-only wrangler.jsonc untuk CI.
 * Mempertahankan seluruh pemeriksaan target, binding, observability,
 * CORS, vars, dan secret yang sebelumnya dilakukan inline di workflow.
 */

import { readFileSync, existsSync } from "node:fs";
import { parseJsonc } from "./parse-jsonc.mjs";

const FILE = process.env.WRANGLER_CONFIG ?? "wrangler.jsonc";
const REQUIRED = (process.env.REQUIRED_KEYS ?? "name,main,compatibility_date")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

if (!existsSync(FILE)) fail(`File konfigurasi tidak ditemukan: ${FILE}`);

let raw;
try {
  raw = readFileSync(FILE, "utf8");
} catch (err) {
  fail(`Tidak bisa membaca ${FILE}: ${err.message}`);
}

let cfg;
try {
  cfg = parseJsonc(raw);
} catch (err) {
  fail(`${FILE} gagal di-parse sebagai JSONC: ${err.message}`);
}

if (cfg === null || typeof cfg !== "object" || Array.isArray(cfg)) {
  fail(`${FILE} harus berisi objek JSON di level atas`);
}

const missing = REQUIRED.filter((key) => cfg[key] === undefined);
if (missing.length) fail(`Field wajib hilang di ${FILE}: ${missing.join(", ")}`);

if (cfg.name !== "gudangai-rudy-pwa-69") fail(`Unexpected Worker name: ${cfg.name}`);
if (cfg.main !== "worker.js") fail(`Unexpected Worker entrypoint: ${cfg.main}`);
if (cfg.assets?.directory !== "./dist") fail("Unexpected assets directory");
if (!cfg.assets?.run_worker_first?.includes("/assets/*")) {
  fail("Hashed assets must pass through Worker first");
}
if (cfg.keep_vars !== true) fail("keep_vars must be true");

const obs = cfg.observability;
if (
  obs?.redact_query_string !== true ||
  obs?.logs?.enabled !== true ||
  obs?.logs?.head_sampling_rate !== 1 ||
  obs?.logs?.invocation_logs !== true ||
  obs?.logs?.persist !== true ||
  obs?.traces?.enabled !== true ||
  obs?.traces?.head_sampling_rate !== 0.05 ||
  obs?.traces?.persist !== true
) {
  fail("Canonical observability logs/traces policy mismatch");
}

const corsOrigins = String(cfg.vars?.ALLOWED_ORIGINS || "")
  .split(",")
  .map((value) => value.trim());
for (const origin of [
  "https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev",
  "https://gudangai-rudy-pwa-live.vercel.app",
]) {
  if (!corsOrigins.includes(origin)) fail(`Active canonical CORS origin missing: ${origin}`);
}
for (const origin of [
  "https://nasgor69.com",
  "https://app.nasgor69.com",
  "https://www.nasgor69.com",
]) {
  if (corsOrigins.includes(origin)) fail(`Retired CORS origin must not be configured: ${origin}`);
}

if (cfg.vars?.GUDANGAI_TRANSACTION_SHADOW_ENABLED !== "true") {
  fail("Shadow Mode must be explicitly enabled in reviewed source configuration");
}
if (cfg.vars?.GUDANGAI_BACK_WRITES_ENABLED !== "true") {
  fail("GUDANGAI_BACK_WRITES_ENABLED must remain true");
}
if (cfg.ai?.binding !== "AI") fail("AI binding must be AI");

const db = cfg.d1_databases?.find((item) => item.binding === "DB");
if (
  db?.database_name !== "gudangai-rudy-pwa-69-db" ||
  db.database_id !== "76d2e260-1435-4b26-8324-a331cb8ea3f0" ||
  db.migrations_dir !== "migrations"
) {
  fail("Agent history D1 binding is incomplete");
}

const requiredSecrets = [
  "ANTHROPIC_API_KEY",
  "GUDANGAI_BACK_TOKEN",
  "GUDANGAI_SHEETS_API_SECRET",
  "NOTION_API_KEY",
  "SUPABASE_URL",
];
if (!requiredSecrets.every((key) => cfg.secrets?.required?.includes(key))) {
  fail("Required Worker secrets are not declared");
}
for (const key of [
  "GUDANGAI_SHEETS_API_URL",
  "GUDANGAI_BACK_API_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "FRONT_WRITE_USER_IDS",
  "GUDANGAI_BACK_WRITES_ENABLED",
]) {
  if (!String(cfg.vars?.[key] || "").trim()) fail(`Required Worker variable missing: ${key}`);
}

if (cfg.preview_urls !== undefined && typeof cfg.preview_urls !== "boolean") {
  fail(`preview_urls harus boolean, ditemukan: ${typeof cfg.preview_urls}`);
}
if (cfg.d1_databases !== undefined && !Array.isArray(cfg.d1_databases)) {
  fail("d1_databases harus array");
}
if (cfg.assets !== undefined && (typeof cfg.assets !== "object" || cfg.assets === null)) {
  fail("assets harus objek");
}

console.log(`✓ ${FILE} valid (JSONC)`);
console.log(`  name              : ${cfg.name}`);
console.log(`  main              : ${cfg.main}`);
console.log(`  compatibility_date: ${cfg.compatibility_date}`);
console.log(`  preview_urls      : ${cfg.preview_urls}`);
console.log("  canonical target, bindings, migrations, vars, CORS, observability and secret declarations OK");
console.log("  Semua nilai konfigurasi dipertahankan apa adanya.");
