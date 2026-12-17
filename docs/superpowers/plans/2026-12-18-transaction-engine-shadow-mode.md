# GudangAI Transaction Engine — Shadow Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Tambahkan endpoint evaluasi transaksi `Barang keluar` yang terautentikasi, membaca stok live, dan menyimpan hasil simulasi immutable ke D1 tanpa menulis stok.

**Architecture:** Pure evaluator di modul Worker terpisah; route Worker memverifikasi Supabase session, membaca `getStockByCode` melalui gateway read-only, lalu menyimpan event ke D1. Existing stock writer, Apps Script, Supabase mutation ledger, dan browser outbox tidak disentuh.

**Tech Stack:** Cloudflare Workers, D1/SQLite migrations, JavaScript ES modules, Node test runner/Vitest.

**Spec:** `docs/superpowers/specs/2026-12-18-transaction-engine-shadow-mode-design.md`

## Global Constraints

- Shadow Engine hanya mengevaluasi `Barang keluar` pada fase pertama.
- Hasil yang diizinkan: `SUFFICIENT`, `SHORTAGE`, `UNVERIFIABLE`, `REJECTED`.
- Shadow tidak menulis/mengubah stok, PO, atau ledger transaksi bisnis.
- Hanya sumber baca `getStockByCode` yang digunakan untuk mengambil snapshot.
- Idempotency key adalah pasangan `user_id + request_id`; payload berbeda dengan key sama ditolak.
- D1 ledger append-only; UPDATE/DELETE ditolak trigger.
- Tidak mengubah Code.gs, api.js, offlineStore.js, Supabase migrations, BACKEND_VERSION, secrets, Wrangler vars, atau binding.
- Tidak merge atau deploy produksi.

## Review Focus

- Request tanpa session, operator di luar FRONT_WRITE_USER_IDS, atau D1 binding tidak boleh membaca Sheets atau menulis D1.
- Payload invalid ditolak sebelum fetch sumber.
- Sumber stok timeout, error, atau nilai tidak valid menjadi UNVERIFIABLE.
- Retry dengan request ID sama tidak boleh membuat event duplikat.
- Request ID sama dengan payload berbeda harus conflict.
- Route Shadow tidak boleh memanggil handler atau endpoint write.

---

### Task 1: Pure evaluator dan test kontrak

**Files:**
- Create: `cloudflare/transactionShadow.js`
- Create: `tests/transaction-shadow.test.mjs`

**Interfaces:**
- `validateShadowRequest(input)` mengembalikan error terstruktur atau payload ternormalisasi.
- `evaluateShadowOutgoing({ request, stock })` menghasilkan keputusan deterministik dan alasan.

- [ ] Tulis test untuk payload valid/invalid, qty sama dengan stok, qty lebih besar dari stok, stok hilang/non-numeric, dan entitas invalid.
- [ ] Jalankan test untuk memastikan gagal karena modul/fungsi belum ada.
- [ ] Implementasikan fungsi pure tanpa fetch, D1, atau side effect.
- [ ] Jalankan test dan pastikan seluruh kasus lulus.

### Task 2: D1 append-only audit ledger

**Files:**
- Create: `migrations/0002_transaction_shadow_events.sql`
- Create: `cloudflare/transactionShadowLedger.js`
- Create: `tests/transaction-shadow-ledger.test.mjs`

**Interfaces:**
- `writeShadowEvent(db, event)` idempotent untuk user/request/payload sama dan conflict untuk payload berbeda.
- `getShadowEvent(db, userId, requestId)` mengambil event yang sudah tersimpan.

- [ ] Tulis test D1 adapter untuk insert, replay, identity conflict, dan error database.
- [ ] Jalankan test untuk memastikan gagal.
- [ ] Buat tabel unique `(user_id, request_id)` dan trigger yang menolak UPDATE/DELETE.
- [ ] Implementasikan ledger dengan prepared statements; tidak menyediakan update/delete.
- [ ] Jalankan tes ledger termasuk trigger append-only.

### Task 3: Endpoint Worker Shadow

**Files:**
- Modify: `worker.js`
- Modify: `scripts/test-agent-worker.mjs`
- Modify: `package.json` bila perlu memasukkan test baru ke `test:agent`.

**Interfaces:**
- `POST /api/transaction-shadow/evaluate`
- Wajib auth Supabase, payload limit, D1 binding, live `getStockByCode`, evaluator pure, dan insert D1.
- Gagal closed jika auth, DB, atau sumber stok tidak tersedia.
- Tidak mengubah route /api/front, /api/back, /api/data, atau /api/mutation-history.

- [ ] Tambahkan tes route: unauthenticated, wrong method, invalid payload, D1 missing, source unavailable, successful evaluation, duplicate replay, payload conflict.
- [ ] Jalankan tes untuk memastikan gagal.
- [ ] Tambahkan route dan handler terisolasi; pass `env` dan origin secara eksplisit.
- [ ] Pastikan semua error response tidak membocorkan token/credential.
- [ ] Jalankan tes route dan suite agent.

### Task 4: Audit kontrak dan dokumentasi

**Files:**
- Modify: `docs/WORKER-ACTION-HANDLER-MATRIX.md`
- Create: `docs/superpowers/reports/transaction-shadow-audit.md`

- [ ] Catat route baru, efek D1 audit, sumber baca, dan non-effects.
- [ ] Verifikasi static search tidak menemukan pemanggilan write handler dari modul Shadow.
- [ ] Jalankan `npm run test:agent`, `npm test`, `npm run lint`, dan `npm run build`.
- [ ] Buat PR draft untuk review; jangan merge/deploy.
