# Draf kontrak penulisan Apps Script Gudang Belakang

Status: **proposal untuk review; bukan source backend resmi dan belum disetujui untuk produksi**  
Tanggal audit: 2026-12-01  
Batasan: hanya desain kontrak; tidak ada deployment Apps Script, spreadsheet, secret, atau Worker yang diubah.

## Sumber bukti dan batas kepastian

- `worker.js` pada branch audit menyediakan `POST /api/back`, memverifikasi sesi Supabase, membatasi action tulis ke `submitTransaction`, memvalidasi payload, meneruskan token BACK dari konfigurasi server, dan menerapkan gate `GUDANGAI_BACK_WRITES_ENABLED`.
- `src/data/backApi.js` dan `src/warehouse/BackWarehouseApp.jsx` adalah klien/form operasional yang sudah ada. Identitas operasi `clientTxId` dipertahankan saat retry; identitas dirotasi setelah payload diedit.
- `docs/GUDANG_BELAKANG_INTEGRASI_BACK_2.1.0.md` menyatakan backend Apps Script BACK yang live belum dibuktikan dari source saja.
- Artifact `apps-script/submitTransaction.gs` hanya contoh handler submit. Ia menulis ke sheet asumsi `Transaksi`; tidak membuktikan target sheet, skema riwayat, perubahan stok, pembacaan ulang, pembatalan, maupun rekonsiliasi. Jangan menempelkan atau deploy file itu sebagai backend lengkap.

Nama sheet, spreadsheet ID, urutan kolom riwayat 21 kolom Front, aturan saldo Back, dan bentuk deployment Apps Script Back yang berwenang masih harus dikonfirmasi pemilik sistem. Jangan menebaknya dari artifact.

## Kontrak Worker → Apps Script yang diusulkan

Worker tetap satu-satunya pintu tulis browser. Browser mengirim sesi Supabase ke `/api/back`; Apps Script menerima permintaan hanya dari jalur server yang dikonfigurasi. Jangan menerima URL, spreadsheet ID, nama sheet, actor, token Apps Script, atau action arbitrer dari browser.

| Elemen | Kontrak proposal |
|---|---|
| Action | Hanya `submitTransaction` untuk tulis pada fase awal. GET tetap dibatasi allowlist read-only tersendiri. |
| `type` | `MASUK`, `KELUAR`, atau `RUSAK`, dinormalisasi uppercase. |
| `entity` | `CV`, `PT`, atau `BAHAN_BAKU`; jangan menyatukan saldo FRONT dan BACK. |
| `tanggal` | Opsional; bila ada wajib tanggal kalender nyata format `YYYY-MM-DD`, ditafsirkan dalam zona operasional yang disepakati (default yang ada di sistem: Asia/Jakarta). |
| `clientTxId` | Wajib, stabil untuk satu operasi logis, 8–128 karakter `[A-Za-z0-9_-]`. Retry payload identik wajib memakai ID yang sama. |
| `items` | Array 1–35 item; SKU/prefix mengikuti allowlist Worker saat ini; `qty` harus finite, positif, dan ≤ 1.000.000; keterangan dibatasi 240 karakter. |
| Respons sukses | `success:true`/`ok:true`, ID server, client ID, status, dan bukti read-back yang mengonfirmasi semua item. |
| Respons penolakan | `success:false`/`ok:false` dengan kode stabil dan pesan aman; Worker tidak mengubah penolakan bisnis menjadi sukses. |

### Idempotensi dan keadaan tidak pasti

Google Sheets dan Script Properties tidak menyediakan transaksi atomik lintas keduanya. Karena itu, jangan menyebut skema ini "atomik" hanya karena memakai `LockService`.

1. Di dalam `ScriptLock`, validasi keseluruhan payload dan hitung digest kanonis dari data transaksi (abaikan hanya properti transport yang secara eksplisit bukan bagian identitas).
2. Cari ledger berdasarkan `clientTxId`. ID yang sama dengan digest sama harus mengembalikan status/hasil operasi yang sudah tercatat tanpa menambah efek stok. ID yang sama dengan digest berbeda harus ditolak sebagai konflik idempotensi.
3. Sebelum menulis ulang operasi berstatus tidak pasti, rekonsiliasi `clientTxId`/ID item terhadap catatan backend yang telah ditulis. Bila sudah lengkap, perbaiki/selesaikan status ledger dan kembalikan hasil; jangan append ulang.
4. Simpan status yang dapat dipulihkan (misalnya `PROCESSING`, `APPLIED`, `REJECTED`, `PENDING_REVIEW`) dan jejak item/ID deterministik. Tetapkan urutan persistensi, rekonsiliasi crash, dan kebijakan retensi bersama pemilik sebelum implementasi. Kegagalan di antara append dan ledger harus bisa dipulihkan dengan read-back.
5. Worker/PWA hanya menandai Outbox `SENT`/sukses setelah backend mengonfirmasi dan pembacaan ulang cocok. Timeout adalah hasil ambigu: pertahankan ID dan lakukan status/read-back sebelum retry.

### Data, stok, dan riwayat

- Source Apps Script resmi harus membuktikan dari mana saldo Back dibaca dan bagaimana satu transaksi memengaruhi saldo. Handler artifact saat ini hanya menambah baris; ia tidak memenuhi kebutuhan itu.
- Bentuk riwayat Back harus disepakati secara eksplisit, termasuk satu baris per item atau per transaksi, ID transaksi/item, timestamp, jenis, entitas, kode, qty, actor terverifikasi, status, serta metadata rekonsiliasi. Jangan mengklaim kompatibel dengan 21 kolom Front sampai pemetaan kolom Front diverifikasi terhadap source dan data live.
- Pertahankan source/ledger historis; jangan hapus sheet lama, ledger idempotensi, atau riwayat untuk merapikan skema. Migrasi memerlukan pemetaan dan rekonsiliasi terukur terlebih dahulu.
- Nilai actor hanya boleh ditambahkan oleh Worker dari identitas sesi terverifikasi. Handler tidak boleh mempercayai `actor` yang dikirim klien.

## Keamanan deployment

- Simpan token Apps Script sebagai Cloudflare secret `GUDANGAI_BACK_TOKEN` dan Script Property BACK; jangan masukkan nilainya ke source, artifact, log, URL dokumentasi, atau bundle.
- Contoh artifact menaruh token sebagai query parameter. Jangan adopsi pola itu tanpa threat review: query dapat masuk access log/diagnostik. Pilih transport server-to-server yang disetujui dan redaksi URL/log. Jangan mencatat body sensitif.
- Autentikasi Supabase membuktikan identitas, bukan otomatis hak menulis. Tetapkan sumber peran/otorisasi operator sebelum gate tulis dapat dibuka.
- Terapkan validasi ulang di Apps Script. Validasi Worker bukan pengganti validasi backend karena endpoint Apps Script dapat diakses langsung jika deployment mengizinkannya.
- Gate tulis harus tetap nonaktif sampai kontrak disetujui dan seluruh uji non-produksi lulus. Health check saja bukan bukti tulis aman.

## Acceptance gates sebelum implementasi/live cutover

1. Pemilik mengonfirmasi deployment Apps Script canonical, versi, spreadsheet target, nama/struktur sheet, zona waktu, sumber saldo, dan izin akses.
2. Buat test spreadsheet/deployment non-produksi terisolasi dan dokumentasikan skema aktual.
3. Uji input valid/invalid, format tanggal, 35/36 item, setiap tipe dan entitas, SKU lintas prefix, qty batas, konflik digest, duplikasi replay, timeout setelah penulisan, pemulihan `PROCESSING`, dan read-back.
4. Pastikan pengiriman ulang ID yang sama tidak menambah baris/efek saldo; payload berbeda dengan ID sama ditolak.
5. Pastikan Front dan Back tetap terpisah, riwayat hanya berisi satu representasi per transaksi/item sesuai model yang disetujui, dan Outbox tidak menganggap respons ambigu sebagai sukses.
6. Uji sesi valid/tidak valid dan role tidak berwenang; cek tidak ada token di URL/log/bundle.
7. Baru setelah review pemilik, hasil CI, dan smoke test non-produksi lengkap, pertimbangkan membuka gate dan deployment. Draf ini sendiri tidak mengotorisasi langkah tersebut.
