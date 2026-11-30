# Status Integrasi Gudang Depan ↔ Gudang Belakang

- Target branch: `feature/gudang-belakang-back-2.1.0`
- Baseline checkout yang dipakai: `main` dari repo terhubung, commit `5120915` (shallow checkout)
- Commit `6841222` dan baseline `aa60694` tidak tersedia pada origin maupun checkout ini; perubahan pada branch ini direkonstruksi dari lampiran yang dapat dibaca dan source repo aktif.
- Scope: jangan merge/deploy produksi tanpa persetujuan; jangan mengubah kontrak/source API FRONT; selector belum di-mount ke halaman.

## Perubahan yang disiapkan

- Normalizer stok dan identitas unik `warehouseId|entity|kode` untuk pemisahan stok FRONT/BACK.
- Service layer pemilihan FRONT/BACK/COMBINED, pembacaan stok/dashboard/riwayat, health-check, dan submit transaksi.
- Client BACK same-origin untuk `/api/back`; browser hanya membawa access token Supabase.
- Worker route `/api/back` memverifikasi sesi Supabase, memakai URL BACK dari var dan token backend dari secret, membatasi action serta memvalidasi payload transaksi; tulis BACK default OFF sampai kontrak Apps Script/idempotensi diverifikasi.
- Transfer dua tahap dengan konfirmasi eksplisit, ID transaksi stabil, pencatatan status, tanpa retry otomatis ketika hasil tidak pasti.
- Unit tests normalizer serta pengujian worker gateway.

## Status uji live yang dilaporkan operator

- Apps Script BACK-2.1.0: health + token PASS; `getSourceMetadata` PASS; `getAllStock` PASS, HTTP 200, 179 item, sekitar 6,9 detik.
- Metadata: spreadsheet `COLSTOR BELAKANG NOVEMBER '26`, periode November 2026 (`2026-11`); Stock CV 58 item dan Stock PT 85 item; contoh CV-0001 Ayam Fillet Dada, akhir 7000, AMAN.
- Uji tersebut menguji Apps Script langsung, bukan route Worker `/api/back`.
- Token pernah tersimpan sebagai Worker var teks biasa menurut operator. Rekomendasi: pindahkan ke Cloudflare secret `GUDANGAI_BACK_TOKEN`, hapus var lama, tanpa menyalin nilainya ke repo.

## Belum terverifikasi / dibatasi

1. Route `/api/back` belum dideploy atau diuji di Worker produksi.
2. Source Apps Script BACK lengkap `docs/Code.gs.BACK-2.1.0.gs` tidak terdapat pada checkout/lampiran yang tersedia; file sumber terpasang tidak boleh direka dari asumsi karena format sheet/write-back produksi belum diverifikasi.
3. Belum ada uji transaksi tulis, transfer langsung, atau 20 skenario end-to-end terhadap spreadsheet.
4. Selector sengaja belum diintegrasikan ke Stok/Dashboard/Input; tidak ada perubahan perilaku UI produksi.
5. Gateway production belum di-deploy; hasil simulasi Worker lokal tidak membuktikan URL/token/runtime konfigurasi Cloudflare.

## Verifikasi checkout ini

- `npm ci --no-audit --no-fund`: PASS.
- `npm test`: PASS — 82 Vitest tests dan 22 Node tests.
- `npm run test:agent`: PASS, termasuk pengujian `/api/back` dengan mock Supabase/Apps Script.
- Tes fokus `warehouseNormalizer`, `backApi`, `warehouseTransfer`: PASS — 18 tests.
- `npm run lint`: PASS (repo memiliki warning lint lama); lint file sumber yang berubah: 0 warning, 0 error.
- `npm run build`: PASS.
- `node --check` untuk Worker dan test runner serta parse JSONC `wrangler.jsonc`: PASS.
