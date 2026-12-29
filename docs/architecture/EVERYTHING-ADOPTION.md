# GudangAI-69 — Adaptasi Teknologi dan Desain dari Everything

Status: tahap implementasi bertahap  
Referensi utama: https://github.com/HeyPuter/everything

## Tujuan

Mengambil pola produk, interaksi, ketahanan, aksesibilitas, dan pengujian terbaik dari Everything untuk memperkuat GudangAI-69. Ini adalah adaptasi terarah, bukan penggabungan dua aplikasi atau penggantian stack GudangAI.

## Prinsip integrasi yang tidak boleh dilanggar

1. Spreadsheet dan Google Apps Script tetap menjadi sumber data stok/transaksi resmi.
2. Jalur tulis transaksi utama tetap melalui kontrak `bulkTransaction` yang sudah ada. UI baru tidak boleh menulis langsung ke spreadsheet, D1, atau Supabase.
3. Validasi stok tetap read-only. Tidak boleh membuat transaksi, mengurangi stok, atau mengubah status PO sebagai efek samping tampilan.
4. Pertahankan autentikasi Supabase, API Worker canonical, D1, antrean sinkronisasi, idempotensi, pemisahan Gudang Depan/Belakang, serta kompatibilitas `BACKEND_VERSION`.
5. Tidak mengimpor Puter.js/KV/FS atau mengganti model penyimpanan Everything ke aplikasi ini.
6. Setiap fitur baru harus memiliki keadaan loading, kosong, gagal, dan berhasil yang jelas; angka tidak boleh direkayasa saat sumber live gagal.
7. Perubahan harus diuji di Android/mobile dan desktop, termasuk keyboard, sentuhan, pembaca layar, serta `prefers-reduced-motion`.

## Pola Everything yang layak diadaptasi

### A. Inventory — pengalaman kerja gudang

Referensi: `src/inventory/README.md`, `src/inventory/src/lib/persistence.js`, `src/inventory/tests/integrity.test.js`.

- Halaman detail barang yang menjadi pusat informasi SKU: stok per lokasi, unit/kemasan, lot/kedaluwarsa bila datanya tersedia, riwayat, dan tautan ke aksi terkait.
- Ringkasan stok minimum, estimasi kebutuhan, dan rekomendasi reorder sebagai informasi yang harus disetujui operator; bukan transaksi otomatis.
- Pencarian cepat, filter, scan barcode, bulk review, CSV, dan laporan dengan status sumber/timestamp yang jelas.
- Pola audit yang mengikat perubahan dan riwayat secara konsisten.
- Pola pemulihan untuk kegagalan jaringan, respons terlambat, retry, sesi ganda, dan operasi yang hasilnya belum pasti.

**Batas adaptasi:** jurnal immutable milik Inventory ditulis untuk Puter KV dan tidak dipindahkan ke D1 atau Apps Script. GudangAI harus tetap memakai backend transaksi resmi dan kontrak idempotensinya sendiri. Prinsip recovery dan test case boleh diadaptasi setelah dipetakan ke backend yang ada.

### B. Tasks dan Projects — eksekusi operasional

- Checklist harian dan tugas operator yang punya pemilik, tenggat, status, dan bukti penyelesaian.
- Tampilan progres pekerjaan/PO yang membedakan belum mulai, berjalan, tertahan, dan selesai.
- Riwayat perubahan dan filter agar supervisor dapat menelusuri pekerjaan tanpa mencampur data contoh dengan data operasional.
- Pengingat harus berasal dari data yang benar-benar tersimpan dan tidak boleh mengirim atau mengubah transaksi.

### C. Spreadsheet — pengelolaan data

- Filter, pencarian, pengurutan, tampilan tabel yang nyaman di layar kecil, serta ekspor yang mempertahankan nilai sumber.
- Navigasi detail dari baris SKU/PO tanpa kehilangan filter dan posisi scroll.
- Optimasi rendering daftar besar hanya jika pengukuran menunjukkan kebutuhan.

### D. Design system dan interaksi

- Satu set token semantik untuk warna, permukaan, elevasi, fokus, status, jarak, radius, dan tipografi.
- Pertahankan tiga identitas GudangAI: Soft Light, Deep Ocean, dan Graphite Titanium; komponen baru wajib konsisten di ketiganya.
- Responsif, target sentuh minimal 44px, kontras teks WCAG AA, fokus keyboard terlihat, dan animasi mengikuti reduced-motion.
- Satu sumber state untuk setiap panel/detail; hindari interaksi yang hanya bergantung pada efek DOM atau gesture yang tidak memiliki fallback klik/keyboard.

## Tahapan implementasi

### Tahap 1 — Keandalan interaksi dan fondasi desain
- [x] Perbaiki aktivasi kartu status segitiga: klik/tap native membuka detail; drag hanya memindahkan kartu; drag tidak boleh ikut membuka detail.
- [x] Tambahkan pengujian pointer tap, drag suppression, dan aktivasi tombol native.
- [ ] Audit semua kartu beranda, panel detail, dan navigasi mobile di tiga tema.

### Tahap 2 — Pengalaman Inventory
- [ ] Audit halaman Stok, Input, PO, Riwayat, Sinkronisasi, dan detail SKU.
- [ ] Rancang detail SKU yang hanya membaca sumber resmi dan menampilkan lokasi, stok, status, timestamp, serta riwayat.
- [ ] Perkuat pencarian/filter/scan/CSV berdasarkan kontrak data yang sudah tersedia.
- [ ] Tambahkan uji regresi untuk data kosong, API gagal, nilai tidak valid, dan daftar besar.

### Tahap 3 — Tugas dan progres operasional
- [ ] Petakan tugas harian, reminder, PO, dan checklist yang sudah ada.
- [ ] Hilangkan data contoh dari tampilan operasional; data demo harus diberi label dan tidak pernah bercampur dengan data live.
- [ ] Tambahkan status pemilik/tenggat/bukti hanya jika model data dan otorisasi sudah jelas.

### Tahap 4 — Ketahanan dan pemulihan
- [ ] Buat matriks uji jaringan putus, timeout, respons hilang setelah commit, retry, tab ganda, dan reload.
- [ ] Pastikan retry menggunakan identitas operasi/idempotensi yang sudah disediakan backend; jangan menciptakan jalur tulis kedua.
- [ ] Pastikan UI membedakan sukses terkonfirmasi, tertunda, gagal, dan hasil belum diketahui.

### Tahap 5 — Pemeriksaan visual dan produksi
- [ ] Uji viewport 360–1440px, ketiga tema, reduced-motion, keyboard, dan sentuhan.
- [ ] Jalankan lint, unit, kontrak transaksi, agent, build, dan smoke test.
- [ ] Buka PR terpisah per tahap; merge hanya setelah semua checks hijau.
- [ ] Deploy hanya melalui workflow canonical dengan persetujuan eksplisit dan verifikasi pascadeploy.

## Ruang lingkup tahap pertama

Tahap pertama hanya mengubah interaksi kartu status dashboard dan menambahkan tes. Tidak mengubah sumber data, API, transaksi, PO, autentikasi, D1, Worker, konfigurasi rahasia, atau workflow deployment.
