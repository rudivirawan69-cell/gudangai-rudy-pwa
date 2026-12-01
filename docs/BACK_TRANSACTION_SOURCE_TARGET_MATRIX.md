# Matriks pemetaan source dan target transaksi Gudang Belakang

Audit: 2026-12-01 · Branch kerja: `v0/warehouse-sync-audit` · Status: source mapping; **tidak ada perubahan production/backend eksternal**.

## Batas repositori

| Repositori | Peran | Bukti/status | Perlakuan |
|---|---|---|---|
| `rudivirawan69-cell/gudangai-rudy-pwa` | Satu-satunya aplikasi utama PWA + Worker + klien Gudang Depan/Belakang | Checkout saat ini `v0/warehouse-sync-audit`, HEAD `516917c`; Worker Back `/api/back` dan UI BACK sudah berada di source utama | Integrasi yang disetujui masuk melalui branch/PR repo ini. Jangan mengganti source PWA dengan repositori artifact. |
| `lee-gudangai-transaction-path-730adebcebe8432b` (artifact Cloudflare) | Contoh jalur submit transaksi Back | Checkout terpisah, branch `main`, HEAD `ed2d3b3`; berisi README, komponen React mandiri, modul normalisasi, dan satu snippet Apps Script | Read-only sebagai referensi audit. Jangan disalin seluruhnya, jangan diterbitkan sebagai aplikasi kedua. |

## Matriks file artifact → source utama / keputusan

| File artifact | Source/target yang ada atau diperlukan di repo utama | Perbandingan | Keputusan |
|---|---|---|---|
| `README.md` | `docs/GUDANG_BELAKANG_INTEGRASI_BACK_2.1.0.md`, `docs/BACK_APPS_SCRIPT_WRITE_CONTRACT_DRAFT.md` | README menjelaskan pemasangan dan contoh kontrak, tetapi mengasumsikan sheet `Transaksi` serta deployment. Sebagian instruksi belum dibuktikan terhadap backend live. | Simpan sebagai rujukan historis saja. Gunakan draf kontrak sebagai checklist review, bukan instruksi deploy. |
| `backTransactions.js` | `src/data/backApi.js`, `src/data/warehouseService.js`, `src/warehouse/BackWarehouseApp.jsx` | Adapter utama sudah mengirim melalui `/api/back`, validasi Worker, mempertahankan `clientTxId`, dan menerapkan draft lokal yang terintegrasi dengan UI. Modul artifact membuat jalur transport/persistensi lain dan memakai key `localStorage` terpisah. | Jangan salin. Evaluasi helper spesifik hanya bila ada perilaku yang belum dicakup dan tambahkan tes pada adapter utama. |
| `BackWarehouseTransactionPanel.jsx` | `src/warehouse/BackWarehouseApp.jsx` | Form transaksi, item maksimum 35, review, status, dan retry sudah dimiliki halaman Back utama. Komponen artifact bergaya inline dan impor relatif ke lokasi berbeda. | Jangan integrasikan; duplikasi UI dan draft dapat membuat dua kontrak perilaku. |
| `apps-script/submitTransaction.gs` | Source Apps Script BACK resmi yang belum disertakan/terverifikasi di repo utama | Snippet hanya mengimplementasikan action submit ke sheet bernama asumsi `Transaksi`. Tidak ada read route yang digabung, perubahan saldo yang terbukti, rekonsiliasi/read-back lengkap, status pembatalan, atau pemetaan riwayat 21 kolom. Ledger Script Properties ditulis setelah append dan tidak mengikat digest payload. | Kandidat untuk audit desain saja. Jangan salin sebagai backend resmi dan jangan deploy. Minta source lengkap serta metadata deployment/sheet yang disetujui pemilik. |

## Jalur source utama yang diverifikasi

| Tahap | File/komponen | Kontrak saat ini | Status bukti |
|---|---|---|---|
| Input/draft | `src/warehouse/BackWarehouseApp.jsx` | Mengelola tipe, entitas, tanggal, cart, `clientTxId`; batas 35 item; ID dipertahankan pada kegagalan dan dirotasi saat payload berubah | Source terinspeksi; tes transaksi ada |
| Orkestrasi gudang | `src/data/warehouseService.js` | Memilih API Back untuk `warehouseId === BACK`; Front tetap memakai adapter tersendiri | Source terinspeksi |
| Klien HTTP | `src/data/backApi.js` | GET allowlist dan POST `submitTransaction` ke `/api/back` dengan bearer token Supabase | Source/test terinspeksi |
| Gateway | `worker.js` | Validasi sesi, action tulis yang sempit, validasi date/entity/SKU/qty/ID/ukuran body, server-side token BACK, gate tulis, timeout upstream | Source terinspeksi; gate tidak diubah pada pekerjaan ini |
| Backend Apps Script BACK | Deployment di luar repo / artifact snippet | Target sheet, source stok, schema riwayat, versi, ledger, permission belum dipastikan | **Belum terverifikasi; penghambat integrasi** |
| Read-back/Outbox | Backend BACK + kontrak PWA | Perlu bukti hasil server dan rekonsiliasi ID sebelum Outbox menganggap operasi selesai | Jangan disimpulkan hanya dari respons health atau handler contoh |

## Item yang harus dipetakan sebelum integrasi kode backend

| Item kontrak | Target yang perlu dikonfirmasi | Jangan lakukan sebelum bukti tersedia |
|---|---|---|
| Spreadsheet dan deployment | ID/identitas spreadsheet, deployment ID/versi, pemilik, Script Properties, timezone, akses Web App | Jangan mengganti endpoint atau spreadsheet target berdasarkan nama file |
| Model baris | Apakah satu record per item atau transaksi; kolom ID transaksi/item, tanggal, type, entity, kode, qty, keterangan, actor, status | Jangan mengasumsikan sheet `Transaksi` atau menyesuaikan kolom historis secara spekulatif |
| Sumber saldo Back | Sheet/range/fungsi master stok dan aturan MASUK/KELUAR/RUSAK | Jangan menyatakan stok berubah hanya karena row transaksi berhasil ditambahkan |
| Riwayat | Pemetaan field ke riwayat BACK dan hubungan dengan target riwayat FRONT 21 kolom | Jangan campur gudang, menghapus sheet lama, atau menimpa data lama |
| Idempotensi | Identitas request/item, digest payload, ledger state, recovery setelah crash, retensi | Jangan menganggap `LockService` dan kunci Script Properties pasca-append sudah atomik |
| Read-back | Endpoint/status yang mengonfirmasi ID, hasil lengkap/parsial, timestamp dan state | Jangan menandai Outbox `SENT` pada timeout atau respons yang belum terverifikasi |
| Otorisasi | Pemetaan sesi Supabase ke role operator dan batas akses | Jangan menyamakan login valid dengan izin tulis |

## Urutan aman

1. Selesaikan tes CI PR #259 secara lokal dan pastikan hasilnya stabil.
2. Pemilik menyediakan/menyetujui source Apps Script BACK lengkap serta target deployment/spreadsheet; audit harus read-only dahulu.
3. Sepakati kontrak dan skema di `docs/BACK_APPS_SCRIPT_WRITE_CONTRACT_DRAFT.md`; catat keputusan yang belum diketahui, bukan tebakan.
4. Implementasikan hanya di backend uji terisolasi, dengan idempotensi yang dapat direkonsiliasi dan read-back.
5. Tambahkan pengujian kontrak Worker ↔ Apps Script dan verifikasi isolasi Front/Back, retry, timeout, item batas, duplikasi, riwayat, dan saldo.
6. Review pemilik dan seluruh CI sebelum gate tulis/deployment dipertimbangkan. Tidak ada tindakan merge, deploy, secret rotation, atau spreadsheet mutation yang termasuk dalam audit ini.
