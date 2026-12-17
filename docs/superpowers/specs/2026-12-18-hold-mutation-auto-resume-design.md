# Hold → Mutasi → Auto-resume Sinkronisasi — Design

Tanggal: 2026-12-18  
Status: Revisi desain — 62 pasangan sumber diverifikasi; lima variasi nama disetujui bersyarat verifikasi spesifikasi; baseline backend 6.8.3 menunggu audit kode lengkap  
Repositori: `rudivirawan69-cell/gudangai-rudy-pwa`  
Target runtime: Cloudflare Worker produksi `gudangai-rudy-pwa-69` (deploy tidak termasuk tahap desain)

## 1. Tujuan

Ketika item transaksi pengeluaran harian berstatus HOLD, item tetap terlihat di halaman Sinkronisasi dan sistem otomatis membuat tugas/notifikasi di halaman Mutasi. Operator memeriksa pasangan CV/PT, menentukan kuantitas mutasi, lalu mengirimkannya. Setelah kedua sisi mutasi benar-benar tercatat dan diverifikasi, transaksi pengeluaran harian asal otomatis dilanjutkan melalui antrean Sinkronisasi. Item baru hilang dari Sinkronisasi setelah pengeluaran asal mendapat konfirmasi server/read-back yang sah.

Tujuan utamanya adalah menghindari operator harus mencari dan membuat tugas mutasi secara manual, tanpa kehilangan transaksi, menggandakan perubahan stok, atau menandai transaksi selesai hanya berdasarkan klik.

## 2. Temuan kondisi sekarang

- `SyncQueuePage.jsx` menampilkan item antrean dan menyediakan aksi manual `Siapkan Mutasi` melalui `handleStageHoldMutation`.
- `handleStageHoldMutation` mengambil stok live, membangun opsi dari `buildHoldMutationOption`, menyimpan draft Supabase, lalu mencoba menulis riwayat. Kegagalan tulis riwayat saat ini diabaikan dengan `.catch(() => {})`.
- `buildHoldMutationOption` mencocokkan barang berdasarkan nama dan menghitung kuantitas dari surplus/defisit. Ini tidak sesuai dengan aturan baru: pasangan harus memakai daftar resmi, dan kuantitas ditentukan operator.
- `mutationDrafts.js` sudah menyediakan draft Supabase, idempotency key, execution ledger, serta status sisi `PENDING/APPLIED/PENDING_VERIFY/FAILED`. Status eksekusi mencakup `PARTIAL` dan `NEEDS_RECONCILIATION`.
- `api.js` sudah memiliki outbox lokal, `stagePairedMutationQueue()`, sinkronisasi, dan penanganan `pairedMutationId` untuk memperbarui ledger setelah read-back.
- `MutationHistoryDashboard.jsx` masih menyediakan tombol `Tandai selesai manual`; perubahan status riwayat tidak membuktikan bahwa dua sisi transaksi sudah masuk ke spreadsheet.
- Issue #360 sudah melacak penyelesaian workflow draft dan paired execution. Implementasi ini harus memperluas pekerjaan tersebut, bukan membuat transaction writer kedua.

## 3. Pendekatan yang dipertimbangkan

### A. Hanya notifikasi, lalu operator tetap mengirim transaksi asal manual
Mudah dibuat, tetapi tidak memenuhi permintaan auto-resume dan tetap membebankan pekerjaan manual.

### B. Pindahkan/hapus item HOLD dari Sinkronisasi saat notifikasi Mutasi dibuat
Tidak aman. Jika draft atau pencatatan Mutasi gagal, transaksi asal dapat hilang dari antrean tanpa penyelesaian.

### C. HOLD tetap di Sinkronisasi + tugas Mutasi durable + auto-resume setelah read-back dua sisi (dipilih)
Memakai outbox dan ledger yang sudah ada. Item asal tetap terlacak, tugas Mutasi dibuat idempotent, operator mengendalikan kuantitas, dan auto-resume hanya dipicu oleh bukti kedua sisi mutasi telah diterapkan. Transaksi asal dikirim satu kali setelah itu dan tetap di antrean jika gagal.

## 4. Alur pengguna

1. Transaksi pengeluaran harian masuk antrean dan mendapat status HOLD.
2. Sistem menyimpan tugas Mutasi yang terkait ke `source_client_item_id` / `source_transaction_id`. Tugas tampil di halaman Mutasi sebagai "Dari Pengeluaran Harian"; Sinkronisasi tetap menampilkan item asal dengan label "HOLD — Menunggu Mutasi".
3. Notifikasi pada halaman Mutasi menunjukkan item baru, jumlah pengeluaran asal, gudang, entitas, tanggal, kode, nama, dan ID transaksi asal.
4. Sistem menyelesaikan identitas pasangan hanya dari daftar resmi tab `Stok Gabungan Per Divisi` (kolom H `Kode CV`, kolom I `Kode PT/WK/MM`). Prefix `CV-`/`BBCV-` berarti entitas CV; `PT-`/`BBPT-`/`WK-`/`MM-` berarti entitas PT. WK dan MM bukan entitas ketiga.
5. Operator memeriksa kode dan sisa stok kedua entitas, lalu memasukkan kuantitas mutasi sendiri. Input tidak dibatasi oleh stok minimum, surplus, defisit, atau stok yang tersedia. Jika stok menjadi negatif, angka aktual tetap ditampilkan dengan jelas.
6. Validasi sebelum Kirim memeriksa integritas data: kode pasangan resmi, arah CV/PT, kuantitas angka positif, satuan/identitas, gudang, dan ID sumber. Status HOLD atau stok rendah/negatif bukan kesalahan validasi dan tidak memblokir kirim.
7. Klik Kirim membuat dua kaki transaksi dengan jumlah identik: keluar dari entitas sumber dan masuk ke entitas tujuan. String keterangan wajib persis: Sheet Keluar = `Mutasi ke entitas CV` atau `Mutasi ke entitas PT`; Sheet Masuk = `Mutasi dari entitas CV` atau `Mutasi dari entitas PT`. Nilai entitas berasal dari arah transaksi, bukan awalan SKU.
8. Kedua kaki dikirim melalui outbox/transaction writer yang sudah ada. Tidak dibuat writer stok kedua.
9. Ledger menandai masing-masing sisi APPLIED hanya setelah server read-back cocok. Status mutasi DONE/COMPLETED hanya jika kedua sisi APPLIED.
10. Setelah Mutasi COMPLETED, status transaksi pengeluaran asal berubah menjadi READY_TO_SYNC. Auto-resume mengirim transaksi pengeluaran asal melalui outbox yang sama. Pengeluaran asal tetap merupakan transaksi terpisah dan dicatat satu kali.
11. Item asal dihapus dari daftar antrean aktif hanya setelah pengeluaran harian itu sendiri mendapat read-back berhasil dan disimpan ke riwayat Sinkronisasi.
12. Jika mutasi atau pengeluaran gagal, timeout, atau hasilnya ambigu, item tidak hilang; status menjadi perlu verifikasi/rekonsiliasi dan retry memakai ID idempoten yang sama. Pemulihan mutasi memakai forward recovery per sisi (`<execution_id>:OUT` dan `<execution_id>:IN`): cek ID/read-back lebih dulu, lalu hanya tulis sisi yang belum ada; jangan menghapus baris Google Sheets.

## 5. Model status

### Transaksi asal (Sinkronisasi)

- `HOLD_MUTATION_REQUIRED`: Hold terdeteksi; belum ada tugas Mutasi yang selesai dibuat.
- `HOLD_MUTATION_PENDING`: tugas Mutasi durable tersedia; menunggu operator.
- `MUTATION_PROCESSING`: dua kaki mutasi sedang diproses.
- `MUTATION_PARTIAL`: hanya satu sisi terkonfirmasi; jangan kirim pengeluaran asal.
- `MUTATION_RECONCILIATION_REQUIRED`: kegagalan/timeout ambigu; perlu verifikasi.
- `READY_TO_SYNC`: dua sisi mutasi sudah COMPLETED; pengeluaran asal siap dikirim.
- `SOURCE_SYNCING`: pengeluaran asal sedang dikirim.
- `SOURCE_PENDING_VERIFY`: hasil kirim ambigu; lakukan read-back, jangan kirim ulang secara buta.
- `SOURCE_SYNCED`: pengeluaran asal terkonfirmasi; boleh dikeluarkan dari antrean aktif.

### Tugas Mutasi

- `PENDING`: menunggu tindakan operator.
- `QUEUED`: dua kaki sudah di outbox.
- `PARTIAL`: satu sisi sudah diterapkan.
- `NEEDS_RECONCILIATION`: ada kegagalan/hasil ambigu.
- `COMPLETED`: kedua sisi sudah APPLIED dan read-back cocok.
- `REJECTED`: operator menolak; transaksi asal tetap HOLD dan harus ditangani melalui proses koreksi yang sah, bukan dihapus otomatis.

Status riwayat tidak boleh diubah menjadi selesai hanya karena operator menekan tombol. Tombol `Tandai selesai manual` harus dihapus atau diganti dengan tindakan rekonsiliasi yang memerlukan bukti read-back.

## 6. Aturan stok dan akuntansi transaksi

Contoh: transaksi pengeluaran harian PT sebesar 50 tertahan; stok CV 150 dan PT 2. Operator menentukan mutasi CV → PT sebesar 50. Mutasi mencatat CV keluar 50 dan PT masuk 50 (CV menjadi 100; PT menjadi 52). Setelah dua sisi mutasi diverifikasi, transaksi pengeluaran harian PT sebesar 50 dikirim satu kali (PT menjadi 2). Ini dua peristiwa yang berbeda: transfer antarentitas dan konsumsi/pengeluaran harian.

Tidak boleh:
- Mengurangi stok CV dua kali.
- Mencatat transaksi pengeluaran harian sebelum mutasi selesai.
- Mengirim ulang mutasi saat hanya pengeluaran asal yang gagal.
- Mengubah kuantitas operator secara diam-diam atau membatasi kuantitas karena stok/minimum.
- Menghapus antrean asal saat hanya notifikasi atau draft Mutasi yang berhasil dibuat.

Jika kuantitas mutasi operator berbeda dari kuantitas pengeluaran asal, nilai pengeluaran asal tetap tidak berubah. Sistem tidak boleh menganggap jumlah mutasi otomatis memenuhi/menyelesaikan seluruh pengeluaran; transaksi asal tetap dikirim sesuai kuantitas aslinya setelah mutasi selesai. Stok negatif yang timbul dari nilai transaksi sebenarnya tetap terlihat dan tercatat.

## 7. Identitas, idempotensi, dan pemulihan

- Satu `source_client_item_id` stabil untuk transaksi asal.
- Satu `source_transaction_id`/idempotency key untuk mengikat tugas mutasi ke transaksi asal.
- Satu `mutation_execution_id` stabil untuk dua kaki mutasi.
- ID client item kedua kaki deterministik dari execution ID dan sisi (source/target).
- Unique constraint di database harus mencegah lebih dari satu tugas aktif/eksekusi untuk sumber yang sama.
- Pembuatan notifikasi, draft, ledger, dan outbox harus aman diulang setelah refresh, pindah perangkat, atau timeout.
- Jangan menghapus outbox asal sebelum sumber berstatus SOURCE_SYNCED dan read-back telah tersimpan.
- Jika ledger dan outbox berbeda, lakukan rekonsiliasi berdasarkan ID; jangan membuat transaksi pengganti dengan ID baru.
- Setiap kaki mutasi memiliki idempotency key terpisah: `<execution_id>:OUT` untuk Sheet Keluar dan `<execution_id>:IN` untuk Sheet Masuk. Pada retry, lakukan lookup/read-back per ID dan tulis hanya kaki yang belum terkonfirmasi (forward recovery); jangan pernah menghapus baris Google Sheets.
- Claim tugas harus atomik di Supabase: satu operasi compare-and-swap `PENDING/READY_TO_SYNC → PROCESSING/SOURCE_SYNCING` dengan `locked_by`, `locked_until`, dan token/lease. Hanya pemenang claim boleh memproses. Lease kedaluwarsa dapat diambil alih setelah pemeriksaan ID transaksi dan status ledger.

## 8. Aturan pasangan dan data stok

- Gunakan pasangan kode resmi dari `Stok Gabungan Per Divisi`, bukan pencocokan nama/fuzzy.
- Daftar pasangan murni untuk workflow mutasi CV↔PT berjumlah **62**: 50 pasangan `CV- ↔ PT-` dan 12 pasangan `BBCV- ↔ BBPT-`.
- Dari 80 baris pasangan yang pernah dihitung pada sheet sumber, 16 pasangan `CV ↔ WK` dan 2 pasangan `CV ↔ MM` dikecualikan dari daftar murni 62. WK/MM tetap diklasifikasikan sebagai entitas PT untuk label arah, tetapi tidak otomatis dimasukkan ke katalog pasangan murni.
- 33 item standalone tidak dibuat pasangan secara otomatis.
- Snapshot kode/nama 62 pasangan disimpan pada `shared/official-mutation-pairs.csv`. CSV harus dicocokkan row-by-row dengan tab sumber terbaru sebelum menjadi runtime map.
- Tampilkan nama, kode CV, kode sisi PT/WK/MM/BBPT, dan sisa stok masing-masing entitas.
- Sisa stok hanya informasi kontekstual, bukan batas jumlah mutasi.
- Data stok yang tidak tersedia/demo/stale atau pasangan tidak ditemukan harus menghasilkan status "perlu pemeriksaan"; sistem tidak boleh menebak pasangan.

**Gate verifikasi identitas barang:** dua pasangan yang ditandai `identity_review=true` di CSV adalah `CV-0079 ↔ PT-0039` (Saos Nasgor Merah; ukuran tercatat 45gr vs 30gr) dan `CV-0090 ↔ PT-0053` (Sosis Vitalia; 420 gram vs 480 gram). Keduanya tetap disimpan sebagai baris sumber, tetapi resolver harus mengembalikan `IDENTITY_REVIEW` dan menolak mutasi otomatis sampai spesifikasi produk dikonfirmasi. Variasi ejaan boleh dinormalisasi hanya untuk tampilan; ukuran, berat, isi, dan spesifikasi tidak boleh dinormalisasi atau diabaikan.



**Keputusan variasi nama (2026-12-18):** pengguna menyetujui lima variasi nama berikut sebagai kandidat pasangan identik: CV-0011/PT-0012 (Chiken Wing Crispy/Chiken Wing), CV-0034/PT-0004 (Ayam Paha Panggang 750 Gr/Ayam Paha Panggang), CV-0094/PT-0055 (Kacang Merah Presto/Kacang Merah), CV-0005/PT-0006 (Cumi - Cumi/Cumi Cumi), dan CV-0009/PT-0037 (Tulang Krongkongan/Tulang Kerongkongan). Persetujuan ini adalah keputusan bisnis untuk menerima variasi nama, bukan bukti spesifikasi fisik sudah cocok. Kelima baris ditandai `name_variation_approved=true` dan `specification_verified=false` di CSV. Sebelum menjadi runtime mapping aktif, verifikasi satuan, berat/ukuran, isi/kemasan, dan spesifikasi produk dari sheet sumber harus lulus. Jika spesifikasi berbeda atau tidak dapat dibuktikan, status menjadi `IDENTITY_REVIEW` dan mutasi diblokir. Dua konflik ukuran yang sudah ada tetap diblokir.

**Gate verifikasi sumber:** CSV harus diverifikasi kembali baris demi baris terhadap tab `Stok Gabungan Per Divisi` (H/I) sebelum dipromosikan menjadi runtime mapping. Tidak boleh menambah pasangan hasil tebakan/fuzzy matching.

## 9. Batasan ruang lingkup

Termasuk:
- Deteksi dan staging otomatis tugas Mutasi dari item HOLD pengeluaran harian.
- Notifikasi dan daftar tugas Mutasi.
- Input kuantitas oleh operator, validasi preflight, dan tampilan stok dua entitas.
- Pengiriman dua kaki lewat outbox yang ada.
- Read-back, ledger, auto-resume transaksi asal, riwayat dan rekonsiliasi.
- Uji integrasi lintas perangkat/retry/timeout/partial success.

Tidak termasuk:
- Perubahan PO, formula sumber stok, rumus Stock Akhir, sumber kebenaran spreadsheet, Supabase Auth umum, sistem Agent/Rubee direct-write, atau UI lain yang tidak terkait.
- Mengubah `BACKEND_VERSION`, konfigurasi deployment, atau binding produksi.
- Menulis langsung ke spreadsheet melalui jalur kedua.
- Deploy/merge otomatis tanpa seluruh pemeriksaan dan persetujuan tahap terkait.

## 10. Kriteria penerimaan

1. Item HOLD pengeluaran harian tetap terlihat di Sinkronisasi dan menghasilkan satu tugas/notifikasi Mutasi.
2. Refresh, retry, dan login perangkat lain tidak membuat tugas atau mutasi duplikat.
3. Pairing hanya menerima kode resmi dan menolak pasangan yang tidak cocok.
4. Operator dapat memasukkan kuantitas positif yang tidak sama dengan jumlah pengeluaran asal; sistem mempertahankan kedua kuantitas secara terpisah.
5. Hold dan stok rendah/negatif tidak memblokir pengiriman mutasi.
6. Kesalahan data ditampilkan sebelum Kirim dan tombol Kirim nonaktif hanya untuk kesalahan integritas data.
7. Dua kaki mutasi menggunakan kuantitas sama dan deskripsi otomatis yang benar.
8. Mutasi tidak berstatus COMPLETED sebelum kedua kaki read-back cocok.
9. Pengeluaran asal tidak dikirim sebelum mutasi COMPLETED.
10. Setelah COMPLETED, pengeluaran asal auto-resume tanpa klik manual dan dikirim hanya sekali.
11. Jika pengeluaran asal gagal/timeout, item tetap di Sinkronisasi dan retry tidak mengulangi mutasi.
12. Item hilang dari antrean aktif hanya setelah pengeluaran asal terkonfirmasi.
13. Riwayat mencatat sumber HOLD, ID asal, kuantitas mutasi, kuantitas pengeluaran, dua entitas, waktu, operator, dan status final.
14. Tidak ada perubahan pada sistem lain dan semua tes/preview smoke lulus sebelum merge/deploy.

## 11. Rencana verifikasi wajib

- Unit: state transition, pair mapping, validation, idempotency, quantity independence.
- Integration: hold → draft/notification → paired outbox → source resume.
- Failure injection: source/target partial success, timeout sebelum/sesudah write, ledger update gagal, browser refresh, dua perangkat, retry bersamaan, RLS denial, stale/missing mapping.
- Regression: antrean normal Masuk/Keluar/Rusak, verifikasi server, history, dan existing sync flows.
- CI + preview smoke harus hijau. Tidak ada live stock write untuk smoke test.
- Deploy produksi hanya setelah persetujuan eksplisit dan bukti seluruh pemeriksaan di atas.

## 12. Keputusan implementasi yang diserahkan kepada builder

- Memilih tabel companion atau memperluas schema draft/ledger secara minimal, dengan migration dan RLS paling sempit.
- Menyimpan warehouse provenance pada tugas HOLD agar tidak mencampur gudang.
- Menentukan mekanisme durable event/outbox server untuk memulihkan tugas lintas perangkat; local IndexedDB saja tidak cukup untuk auto-resume lintas perangkat.
- Mengintegrasikan trigger auto-resume dengan lock/claim atomik agar hanya satu worker/operator memproses sumber yang sama.
- Menjaga satu writer transaksi yang sudah ada dan memanfaatkan Apps Script Idempotency Ledger/read-back.


## 13. Lima pengaman wajib sebelum implementasi

1. **WK/MM dan identitas:** WK/MM diklasifikasikan sebagai entitas PT untuk arah/keterangan, tetapi 16 CV↔WK dan 2 CV↔MM dikecualikan dari daftar pasangan murni. Resolver memakai kode persis; konflik ukuran/spesifikasi menghasilkan `IDENTITY_REVIEW`.
2. **Auto-resume satu kali:** `max_resume_attempts = 1` untuk satu siklus auto-resume. Setelah mutasi COMPLETED, transaksi asal masuk READY_TO_SYNC dan boleh ditulis satu kali melalui outbox. Jangan mengembalikan transaksi ke HOLD hanya karena stok masih kurang/menjadi negatif; stok minus dicatat apa adanya. Kegagalan integritas atau hasil ambigu masuk rekonsiliasi, bukan loop HOLD. Retry jaringan/read-back memakai ID sama dan bukan percobaan tulis baru.
3. **Tanggal transaksi:** tanggal bisnis di Google Sheets harus memakai tanggal transaksi asli yang tersimpan saat HOLD dibuat. Simpan `executed_at`/timestamp aktual terpisah untuk audit; jangan mengganti tanggal transaksi menjadi tanggal ketika PWA dibuka keesokan hari.
4. **Claim lintas perangkat:** claim Supabase wajib atomik, memakai status compare-and-swap serta `locked_by`, `locked_until`, dan lease/token. Satu perangkat saja boleh memproses; lease takeover harus memverifikasi ulang status/ID sebelum melanjutkan.
5. **Forward recovery + backend contract:** tiap sisi mutasi punya ID idempoten terpisah `<execution_id>:OUT` dan `<execution_id>:IN`; retry hanya menulis sisi yang belum ada berdasarkan lookup/read-back. Tidak boleh menghapus baris. String keterangan harus persis seperti di langkah 7. Sebelum implementasi, audit Code.gs aktif untuk membuktikan keterangan tidak ditimpa dan kolom D/E terlindungi/tidak ditulis; tambahkan regression test kontrak kolom. Jika backend saat ini tidak mempertahankan string tersebut, hentikan implementasi writer dan siapkan perubahan backend terisolasi untuk review terlebih dahulu.


## 14. Hasil audit kompatibilitas backend (18 Desember 2026)

File Library terbaru yang ditemukan adalah `Code.gs-6.8.1-PO-ARRIVAL-RECONCILIATION-CANDIDATE.gs`; statusnya kandidat Library, bukan bukti bahwa file tersebut sudah aktif di deployment Apps Script produksi. Pemeriksaan fungsi `addTransaction()` pada kandidat menunjukkan:

- Kolom transaksi ditulis pada B:C dan F:G; D:E tidak ditulis. Ini sesuai kontrak kolom terlindungi.
- `keterangan` normalnya dipertahankan melalui `appendIdentityMarker_()` tanpa menambahkan marker ke teks.
- **Konflik kritis:** untuk `Barang keluar`, jika kuantitas melebihi stok, `addTransaction()` mengubah `finalQty` menjadi `0`, menambahkan teks HOLD ke `keterangan`, dan mengembalikan `STOCK_KURANG_HOLD_QTY_0`. Jalur `bulkTransaction()` juga memiliki logika shortage serupa.
- Karena itu, kontrak saat ini belum memenuhi aturan mutasi/auto-resume yang mengizinkan saldo negatif dan mewajibkan kuantitas operator tetap sama. Menambahkan flag frontend saja tidak menyelesaikan masalah.

**Keputusan keselamatan:** jangan menghubungkan workflow baru ke writer untuk transaksi yang berpotensi kekurangan stok sebelum ada kontrak backend eksplisit dan terotorisasi yang membedakan (a) mutasi berpasangan dan (b) satu kali resume transaksi HOLD. Backend harus memvalidasi identitas execution/task, idempotency per sisi, otorisasi operator, serta memastikan `finalQty` tetap sama dengan `requestedQty` untuk mode khusus tersebut. Default semua transaksi biasa tetap memakai aturan HOLD yang sekarang. Uji harus membuktikan string keterangan tetap persis, dan B:C/F:G tetap menjadi satu-satunya range tulis. Perubahan kandidat backend dan penerapannya harus ditinjau terpisah; jangan mengubah Apps Script produksi dalam tahap ini.
