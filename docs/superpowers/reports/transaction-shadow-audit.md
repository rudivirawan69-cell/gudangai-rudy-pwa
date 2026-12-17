# Transaction Engine — Read-only Repository Audit

Tanggal: 2026-12-18
Branch audit: `feat/transaction-engine-shadow-mode-20261218`
Baseline `main`: `6a068bfc20edbc277806547f58b49c25717cce03`
Worker source blob: `c008a40b3d00ccc086dc760025670e122fc922aa`
Code.gs source blob: `6381367e4f7b93ef39641c0a643d7d46aeaec340`

## Status

Audit source-level jalur transaksi inti telah diperluas sampai dispatcher Worker, dispatcher `doPost/doGet`, penulis transaksi individual/batch, status/read-back, jalur PO, mutasi Supabase, dan browser outbox. Tidak ada kode aplikasi, migrasi, secret, binding, data stok, atau deployment yang diubah dalam audit ini.

Ini bukan bukti keadaan produksi. Skema D1 live, konfigurasi Worker aktif, versi Apps Script yang terpasang, dan efek runtime masih belum diverifikasi.

## 1. Matriks route Worker

| Route | Guard | Efek | Klasifikasi |
|---|---|---|---|
| `POST /api/data` | Supabase session + `READ_ONLY_ACTIONS` | Forward ke gateway Sheets; tidak mengizinkan action di luar daftar baca | Read path; Apps Script action tertentu dapat punya cache/ledger side effect |
| `/api/front` | Supabase session; GET read allowlist; POST action allowlist; write action memerlukan `FRONT_WRITE_USER_IDS` | Front Apps Script; write actions termasuk transaksi dan PO | Mixed read/write; allowlist writer terpisah |
| `/api/back` | Supabase session; GET `BACK_READ_ACTIONS`; POST hanya `submitTransaction`; gate `GUDANGAI_BACK_WRITES_ENABLED` | Back Apps Script | Mixed read/write |
| `/api/mutation-history` GET | Supabase session | Membaca Supabase `mutation_history` milik user | Read ledger |
| `/api/mutation-history` POST | Supabase session + payload validation | Insert draft/history ke Supabase | Write ledger, bukan stock |
| `/api/mutation-history` PATCH | Supabase session + transition check + conditional PATCH | Mengubah status Supabase, termasuk APPROVED → EXECUTED | Write ledger, bukan bukti stock read-back |
| `/api/sync-all` GET | Supabase session | Paralel read dashboard/stok/PO/metrics | Read aggregation; sumber downstream perlu dibedakan |
| `/api/getStatusPO`, `/api/getPOTerlambat` GET | Supabase session + period validation | Baca status PO | Read path |
| `/api/agent`, `/api/claude` POST | Supabase session | Agent; live data memakai daftar read action | Tidak boleh dijadikan writer stok |
| Asset/fallback | CORS + asset routing | Static asset | Tidak relevan ke transaksi |

### Write gates

- FRONT memisahkan `FRONT_READ_ACTIONS` dan `FRONT_WRITE_ACTIONS`. Penulisan memerlukan Supabase user ID yang ada dalam `FRONT_WRITE_USER_IDS`; session valid saja tidak cukup.
- BACK menerima POST hanya untuk `submitTransaction`, memvalidasi payload, lalu memerlukan `GUDANGAI_BACK_WRITES_ENABLED === true`.
- `wrangler.jsonc` repo menyetel `GUDANGAI_BACK_WRITES_ENABLED=true` di vars utama dan `false` di previews. Ini konfigurasi repo, bukan bukti nilai aktif di Cloudflare.

## 2. Dispatcher Apps Script

Root `Code.gs` mempunyai `doPost(e)` dengan 53 action labels dan `doGet(e)` yang memiliki blocklist write/admin tertentu.

### Transaction writer

- `syncTransaction` mensyaratkan `queueApproved=true`, identitas transaksi stabil, tanggal dan entitas valid, lalu mendelegasikan ke `addTransaction`.
- `addTransaction` mengambil `LockService.getScriptLock()`, mengklaim identity ledger, mencocokkan payload untuk mencegah identity reuse, memeriksa stok live, menulis baris ke sheet transaksi, flush, read-back, lalu memperbarui ledger.
- Untuk `Barang keluar` dengan qty melebihi stok, kode root yang diperiksa mengubah qty tulis menjadi 0, menambah keterangan shortage/HOLD, dan mencatat audit HOLD. Ini bukan transaksi pengeluaran penuh.
- `bulkTransaction` membatasi 35 item, melakukan preflight seluruh item, membaca stok satu kali, mengunci script, mengklaim identity per item, menulis batch, read-back per baris, dan melaporkan hasil parsial. Simulasi shortage dilakukan berurutan terhadap in-memory stockMap; hasil batch dapat bergantung urutan item.
- Kedua writer memiliki efek tambahan di luar sheet transaksi: idempotency ledger, audit log, timestamp/properties, cache invalidation, dan pemanggilan `syncDivisionStockLightweight_()`.

### Read/status yang memiliki side effect

Tidak semua action bernama read-only benar-benar bebas mutasi internal:
- `getRequestStatus_` dan `getTransactionStatus` dapat memperbarui baris Idempotency Ledger menjadi APPLIED setelah read-back cocok.
- `maintenanceCleanup(false)` yang dipanggil dari jalur GET dapat menghapus cache dan Script Properties lama serta menulis timestamp maintenance.
- `getStockByCode` membaca master Stock CV/PT, tetapi pada kondisi row cache tidak cocok dapat memanggil `clearMasterCache()` dan `rebuildAndCacheMasterMap()` (CacheService).
- Karena itu Shadow Engine tidak boleh menganggap semua endpoint GET sebagai pure/no-side-effect. Side effect di atas bukan stock write, tetapi tetap harus diketahui.

### Stock source of truth dan turunan

- `getStockByCode` mengambil kolom Stock Akhir dari Stock CV/PT dan mengembalikan `stockAkhir` setelah `clampStockToZero_()`; nilai negatif yang ada di sheet tidak terlihat oleh pemanggil melalui field ini.
- `syncDivisionStockLightweight_()` memperbarui kolom F pada `Data Stok Per Divisi` dari Stock CV/PT dan Stock Bahan Baku. Ini adalah write ke sheet turunan, bukan Stock CV/PT.
- `syncDivisionStock()` dapat membangun ulang keseluruhan `Data Stok Per Divisi`.
- `refreshDashboard(true)` menulis ulang Dashboard dan timestamp; default non-force melewati rebuild berat.

### PO

- `writePurchaseOrder_` memakai ScriptLock dan idempotency ledger, lalu mengosongkan dan menulis ulang range purchase order B6:I.
- `recordPOArrival` memvalidasi identitas PO/periode/entitas/kode, lalu mendelegasikan pencatatan kedatangan ke `addTransaction` pada sheet `Barang masuk`.
- PO, kedatangan PO, dan dashboard refresh bukan bagian dari fase pertama Shadow Engine.

## 3. Browser outbox dan mutasi berpasangan

- `offlineStore.js` memakai IndexedDB dengan transaction completion + read-back verification; pemulihan memilih snapshot terbaru, tidak menggabungkan snapshot yang bisa menghidupkan kembali item lama.
- `api.js` memberi stable client item IDs, transaction IDs, nonce, dan melakukan server read-back sebelum menandai item APPLIED.
- `submitOneItem` dan `submitBatchChunk` benar-benar mengirim write ke Apps Script. Ini tidak boleh dipanggil oleh Shadow Engine.
- `SyncQueuePage.jsx` menyediakan tindakan verifikasi read-back yang tidak mengirim ulang; tombol Kirim Semua memanggil `syncPendingQueue()`, yaitu jalur write legacy.
- Mutasi CV/PT dikirim sebagai dua kaki terpisah. Kegagalan satu sisi dapat menghasilkan status parsial; jangan menganggap kedua sisi atomik.
- Supabase `agent_mutation_executions` adalah ledger pasangan, tetapi status side/readback dapat diubah oleh authenticated caller melalui REST policy. Pemeriksaan `matched === true` pada frontend bukan bukti server yang independen.
- Endpoint `/api/mutation-history` dapat mengubah status APPROVED → EXECUTED melalui PATCH. Status ini adalah metadata ledger, bukan bukti otomatis bahwa Sheets telah read-back.

## 4. D1 dan Cloudflare primitives

- Wrangler mengikat D1 sebagai `DB` ke database `gudangai-rudy-pwa-69-db`; file migration yang ditemukan saat audit adalah `migrations/0001_agent_history.sql`.
- `cloudflare/agentHistory.js` memakai D1 untuk agent conversations/messages. Tidak ditemukan ledger transaksi stok D1 atau transactional outbox.
- Tidak ditemukan binding/class Durable Objects, WorkflowEntrypoint/binding, atau Queue producer/consumer dalam konfigurasi Worker yang diperiksa.
- Skema live D1 tidak dibaca dan tidak boleh diasumsikan sama dengan migration repo.
- Cloudflare Queue delivery at-least-once, jadi jika kelak dipakai semua consumer tetap membutuhkan idempotency. Belum ada alasan untuk menambah queue pada fase evaluasi.

## 5. Temuan risiko dan prioritas

| Prioritas | Temuan | Tindakan untuk Shadow Mode |
|---|---|---|
| P0 | Shadow tidak boleh masuk jalur `/api/front` write atau `/api/back` POST | Gunakan route evaluator terpisah; allowlist source hanya `getStockByCode` |
| P0 | `Code.gs` root repo berlabel V6.6.5, sedangkan backend produksi yang dilaporkan user berbeda | Jangan mengubah Code.gs; wajib verifikasi versi Apps Script produksi sebelum menafsirkan parity |
| P1 | GET/status dapat mengubah ledger/cache | Hindari status/reconcile action sebagai input evaluator; dokumentasikan cache-only effect `getStockByCode` |
| P1 | Stock Akhir yang dikirim `getStockByCode` sudah di-clamp ke nol | Tandai source limitations; jangan klaim dapat mendeteksi nilai negatif asli |
| P1 | Bulk shortage memproses in-memory stockMap secara berurutan | Shadow batch parity harus menguji urutan item; jangan mengasumsikan batch independent |
| P1 | `syncDivisionStockLightweight_()` menulis sheet turunan setelah transaksi | Catat sebagai legacy side effect; jangan panggil dari Shadow |
| P1 | Supabase mutation ledger menerima status/readback update dari client | Jangan jadikan status ledger sebagai bukti server; Shadow audit disimpan terpisah |
| P2 | BACK token dikirim sebagai query parameter upstream | Threat-review terpisah; jangan ubah gateway legacy pada PR Shadow |

## 6. Desain Shadow yang direkomendasikan

- Route terpisah: `POST /api/transaction-shadow/evaluate`.
- Default-disabled melalui GUDANGAI_TRANSACTION_SHADOW_ENABLED; setelah diaktifkan wajib Supabase auth, allowlist FRONT_WRITE_USER_IDS, batas ukuran payload, validasi ketat, dan D1 binding.
- Fase 1 mengevaluasi `Barang keluar` saja, karena shortage/HOLD merupakan aturan keputusan yang relevan.
- Sumber snapshot: `getStockByCode` melalui gateway read path yang sudah ada.
- Keputusan: `SUFFICIENT`, `SHORTAGE`, `UNVERIFIABLE`, atau `REJECTED`.
- D1 ledger append-only dan idempotent per `user_id + request_id`; payload hash berbeda pada key sama harus conflict.
- Tidak ada panggilan ke writer, tidak ada perubahan stok, PO, mutation ledger, atau browser outbox.
- Tidak menggunakan DO/Workflows/Queues pada fase pertama.

## 7. Belum terverifikasi

- Active Worker version, production bindings, environment variables, deployment ID, live D1 schema.
- Apps Script deployed version/source hash dan spreadsheet aktif.
- Apakah root `Code.gs` saat ini sama dengan script yang dipakai endpoint produksi.
- Uji integrasi production dan real read-back.
- Tidak ada migration yang dijalankan, tidak ada deployment, dan tidak ada write stok selama audit.


## 8. Implementasi Shadow di PR #384

- Draft PR: https://github.com/rudivirawan69-cell/gudangai-rudy-pwa/pull/384
- Branch: `feat/transaction-engine-shadow-mode-20261218`
- Berkas baru: pure evaluator, D1 insert-only ledger adapter, migration `0002_transaction_shadow_events.sql`, tiga suite kontrak/ledger/route, design, plan, dan laporan audit.
- Worker menambahkan route terpisah `POST /api/transaction-shadow/evaluate`.
- Route mewajibkan Supabase auth dan D1 binding, memvalidasi payload sebelum membaca sumber, membaca hanya `getStockByCode`, dan menyimpan keputusan ke D1.
- Retry dengan `user_id + request_id` dan payload sama mengembalikan event lama tanpa membaca ulang stok. Payload berbeda dengan identitas sama ditolak HTTP 409.
- Keputusan `UNVERIFIABLE` tetap dicatat saat source read gagal; tidak dikonversi menjadi `SUFFICIENT`.
- Route tidak dipanggil oleh form input atau antrean lama. Tidak ada intersepsi terhadap jalur transaksi legacy.

### Status verifikasi implementasi

- Test contract ditambahkan sebelum modul evaluator dan route dibuat. **RED test run belum dapat dibuktikan** karena sandbox ini tidak dapat mengakses GitHub untuk clone repo.
- GitHub Actions run untuk head commit belum muncul melalui pembacaan workflow run; combined status yang tersedia hanya menunjukkan Vercel checks gagal karena build-rate-limit. Jadi tidak ada bukti CI hijau.
- Build, lint, `npm run test:agent`, full test, D1 migration test terhadap SQLite/D1 sungguhan, dan Worker integration test belum dapat diklaim lulus.
- Review source-level dilakukan melalui PR diff, tetapi belum ada reviewer independen.
- Tidak ada migration yang dijalankan, merge, deployment, atau write stok.


## 9. CI dan verifikasi terbaru (head 2ef9a2a2a9c912c9dc46c6f6d30a0a2150bb9c11)

- Agent Worker Tests: **PASS**, 195/195, 0 failed. Termasuk route auth, payload validation, D1 missing, source read-only, shortage, replay/conflict, dan UNVERIFIABLE.
- GudangAI Supabase Auth checks: **PASS**.
- Notion Read-only Adapter Contract: **PASS**.
- Verify GudangAI PWA: regression suite, Worker syntax, Apps Script syntax/contract tests, lint, dan production build telah selesai **PASS**; Chromium installation masih berjalan dan smoke tests belum mulai.
- GudangAI RUDY CI and Cloudflare Production Deploy: verification gates sampai production build **PASS**; Chromium installation masih berjalan. Deploy job tidak muncul pada PR branch karena workflow membatasi deploy ke refs/heads/main.
- CodeQL Advanced: Python, JavaScript/TypeScript, dan Actions analysis **PASS**.
- Combined status masih menampilkan Vercel preview checks gagal akibat platform build-rate-limit; ini bukan kegagalan tes Worker.
- Migration SQL diuji secara lokal dengan SQLite 3.46.1: insert berhasil, UPDATE dan DELETE ditolak trigger transaction_shadow_events is append-only. Ini bukan pengganti verifikasi terhadap D1 live.

### Batas implementasi saat ini

- Endpoint tersedia di Worker branch tetapi default-disabled (tidak ada GUDANGAI_TRANSACTION_SHADOW_ENABLED di Wrangler vars) dan belum dipanggil otomatis oleh halaman Input, browser outbox, /api/front, atau /api/back. Dengan sengaja tidak ada intersepsi terhadap transaksi legacy. Jadi ini **belum menjadi pemantauan otomatis atas setiap transaksi nyata**.
- Endpoint fase pertama hanya mengevaluasi CV/PT untuk Barang keluar; Gudang Belakang, Bahan Baku, Barang masuk, Barang Rusak, PO, dan mutasi pasangan belum masuk.
- Tidak ada UI untuk melihat daftar audit D1; event hanya disimpan pada ledger dan respons endpoint.
- Tidak ada bukti D1 migration dijalankan pada preview/live.
- TDD RED tidak tercatat sebagai run terpisah; tes ditulis sebelum modul, namun bukti yang tersedia adalah suite hijau setelah implementasi.
