# Integrasi Gudang Belakang BACK-2.1.0

## Arsitektur

Browser hanya memanggil route satu-origin `GET/POST /api/back`. Cloudflare Worker memvalidasi sesi Supabase, mengizinkan daftar action, lalu meneruskan request ke URL Apps Script BACK. Token Apps Script hanya dibaca Worker dari secret `GUDANGAI_BACK_TOKEN`; token tidak dikirim oleh browser.

Variabel runtime Worker:

- `GUDANGAI_BACK_API_URL` — URL Web App Apps Script BACK, HTTPS, disimpan sebagai var non-secret.
- `GUDANGAI_BACK_TOKEN` — token yang sama dengan Script Property backend; simpan sebagai Cloudflare secret, bukan `vars`.
- `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` (atau `SUPABASE_ANON_KEY`) — dipakai untuk memvalidasi access token login.

Simpan token sebagai secret melalui Cloudflare Dashboard atau `wrangler secret put GUDANGAI_BACK_TOKEN`. Setelah secret aktif, hapus salinan token dari vars/dashboard dan jangan pernah memasukkannya ke repository, browser bundle, log, atau tiket.

## Route yang tersedia

Semua request perlu `Authorization: Bearer <Supabase access token>`.

Read-only GET actions: `health`, `getSourceMetadata`, `getAllStock`, `getStockByCode`, `getDashboardData`, `getTransactionHistory`.

Contoh pemeriksaan health:

```http
GET /api/back?action=health
Authorization: Bearer <Supabase access token>
```

Contoh baca semua stok:

```http
GET /api/back?action=getAllStock&entitas=ALL
Authorization: Bearer <Supabase access token>
```

Route menolak action GET di luar allowlist. Action tulis hanya diterima melalui POST `submitTransaction`, dengan validasi type (`MASUK`, `KELUAR`, `RUSAK`), entitas, item, kuantitas, ukuran batch, tanggal, dan format `clientTxId` yang akan dipakai backend untuk deduplikasi. Worker hanya memvalidasi keberadaan/format ID ini, bukan menjamin deduplikasi Apps Script. Tulis BACK dinonaktifkan secara default lewat `GUDANGAI_BACK_WRITES_ENABLED=false`; jangan ubah ke `true` sampai action dan idempotensi pada Apps Script terverifikasi dengan uji non-produksi. Worker tidak mengeksekusi transfer dua arah secara otomatis; transaksi transfer tetap memerlukan konfirmasi operator dan rekonsiliasi manual bila satu sisi tidak terkonfirmasi.

## Format metadata dan stok

Backend sebaiknya memberi `success:true` atau `ok:true` saat berhasil. Respons stok dapat berupa `items` langsung atau `data.items`; tiap item minimal memiliki kode, nama, stok akhir, entitas, dan satuan bila tersedia. Worker tidak menggabungkan atau menjumlah stok antar gudang. Timestamp `sourceReadAt` sebaiknya disertakan untuk menunjukkan waktu pembacaan spreadsheet.

## Uji dan status operasional

Operator melaporkan uji langsung BACK-2.1.0 berhasil: `health`, `getSourceMetadata`, serta `getAllStock` (179 item, respons sekitar 6,9 detik). Uji langsung tersebut bukan uji route Worker. Setelah perubahan Worker ditinjau dan disetujui, deploy Worker secara terpisah lalu verifikasi `GET /api/back?action=health` dengan sesi Supabase yang valid. Jangan menganggap source sudah live hanya dari uji Apps Script langsung.

Jangan deploy atau merge dari PR tanpa persetujuan pemilik repository. Belum ada uji tulis/transfer produksi yang aman; perubahan tidak mengaktifkan pemilih gudang di halaman produksi.
