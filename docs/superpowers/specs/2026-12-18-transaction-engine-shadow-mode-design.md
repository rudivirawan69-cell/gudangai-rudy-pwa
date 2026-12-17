# GudangAI Transaction Engine — Shadow Mode Design

Tanggal: 2026-12-18
Status: Implementasi terisolasi, belum produksi
Baseline: main `6a068bfc20edbc277806547f58b49c25717cce03`

## Tujuan

Menjalankan evaluator transaksi kedua secara paralel dan read-only untuk mengukur apakah keputusan transaksi yang diusulkan konsisten dengan snapshot stok sumber kebenaran. Shadow Engine hanya menghasilkan evaluasi dan audit event. Sistem lama tetap menjadi satu-satunya penulis transaksi produksi.

## Pendekatan yang dipilih

1. **Evaluator di Cloudflare Worker** — validasi kontrak dan menghitung keputusan bayangan secara deterministik.
2. **Cloudflare D1** — ledger audit append-only terpisah dari stok dan dari ledger transaksi bisnis.
3. **Sumber stok** — panggil hanya aksi baca yang sudah diizinkan, terutama `getStockByCode`; tidak memanggil `/api/front` write, `/api/back` POST, atau Apps Script write handler.
4. **Tidak memasang Durable Objects, Workflows, atau Queues pada fase pertama.** Belum ada kebutuhan yang membenarkan tambahan coordinator/orchestrator/queue; browser outbox dan Apps Script idempotency tetap milik sistem lama.

## Alur

- PWA atau operator mengirim permintaan evaluasi dengan request ID stabil, transaction ID, operasi, entitas, SKU, kuantitas, dan tanggal.
- Endpoint default-disabled; hanya aktif bila GUDANGAI_TRANSACTION_SHADOW_ENABLED=true. Setelah aktif, Worker memvalidasi Supabase session, membatasi operator ke allowlist FRONT_WRITE_USER_IDS yang sama dengan writer Gudang Depan, dan memeriksa ukuran/struktur payload.
- Worker membaca stok dari sumber live menggunakan aksi `getStockByCode` yang di-allowlist. Aksi ini tidak menulis stock sheet, tetapi Apps Script dapat memperbarui CacheService master-map bila pointer baris cache tidak cocok; efek cache non-stok ini harus dianggap sebagai side effect yang diketahui.
- Evaluator menghitung keputusan bayangan dan menyimpan hasil ke tabel D1 khusus.
- Permintaan berulang dengan request ID dan payload yang sama mengembalikan hasil lama; ID sama dengan payload berbeda ditolak sebagai konflik.
- Jika sumber stok tidak tersedia/tidak valid, hasilnya `UNVERIFIABLE`; tidak boleh menyimpulkan aman.
- Hasil Shadow tidak memengaruhi keputusan, respons, atau eksekusi jalur transaksi lama.

## Keputusan evaluasi fase pertama

Fase pertama hanya mengevaluasi transaksi `Barang keluar`, karena aturan kekurangan stok dan HOLD merupakan risiko yang paling perlu dibandingkan. Keputusan:
- `SUFFICIENT`: stok live berhasil dibaca dan qty tidak melebihi stok tersedia.
- `SHORTAGE`: stok live berhasil dibaca dan qty melebihi stok tersedia.
- `UNVERIFIABLE`: sumber stok tidak tersedia, gagal, atau nilai stok tidak valid.
- `REJECTED`: payload tidak valid (mis. entitas bukan CV/PT, SKU kosong, qty bukan angka positif, tanggal tidak valid).

Ini hanya klasifikasi simulasi; bukan instruksi menulis stok. Tidak ada proyeksi atau perubahan Stock Akhir. Operasi Barang masuk, Barang Rusak, PO, mutasi CV/PT, dan auto-resume berada di luar fase pertama sampai semantik sumbernya diaudit terpisah.

## Ledger D1

Tabel `transaction_shadow_events` menyimpan identitas request, user ID, operasi, entitas, SKU, qty, stok yang dibaca, waktu baca sumber, keputusan, kode alasan, payload hash, dan waktu pencatatan. Unique key pada (user_id, request_id) memberi idempotensi. Trigger SQLite menolak UPDATE dan DELETE untuk menjadikan tabel append-only.

D1 hanya menyimpan bukti simulasi. D1 bukan sumber kebenaran stok dan tidak boleh dipakai untuk dashboard Stock Akhir.

## Batas keamanan dan keselamatan

- Tidak ada fungsi yang memanggil `addTransaction`, `submitTransaction`, `submitPO`, `recordPOArrival`, `/api/front` write, atau `/api/back` POST.
- Tidak ada perubahan `Code.gs`, Stock CV, Stock PT, Barang masuk/keluar/Rusak, purchase order, Supabase mutation ledger, atau browser outbox.
- Tidak mengubah `BACKEND_VERSION`, secrets, Wrangler vars/bindings, trigger, atau routing produksi yang sudah ada.
- Endpoint Shadow harus fail-closed bila auth, D1, atau sumber stok tidak tersedia.
- Shadow event tidak boleh memblokir atau mengubah transaksi legacy.
- Data audit dibatasi pada field transaksi yang diperlukan; secret/token tidak pernah disimpan.
- D1 production migration dan deployment membutuhkan persetujuan terpisah setelah CI, review, dan verifikasi schema preview.

## Alternatif yang ditolak

- **Durable Objects sekarang:** tidak menggantikan Apps Script LockService selama legacy writers masih bisa menulis tanpa melewati DO.
- **Cloudflare Queues sekarang:** at-least-once delivery menambah deduplikasi dan recovery tanpa manfaat yang terbukti untuk fase evaluasi.
- **Workflows sekarang:** orkestrasi multi-step belum diperlukan; evaluasi satu request dapat selesai dalam satu Worker invocation.
- **Supabase sebagai ledger Shadow:** sudah dipakai untuk draft/riwayat mutasi bisnis; memisahkan audit simulasi di D1 mengurangi risiko mencampur status bisnis dengan hasil evaluasi.
- **Menulis langsung ke Sheets:** dilarang karena Shadow Mode harus bebas efek terhadap stok.

## Kriteria penerimaan

- Default disabled. Setelah diaktifkan eksplisit, auth dan FRONT_WRITE_USER_IDS wajib; tanpa izin tidak ada pembacaan stok atau D1 insert.
- Hanya satu aksi sumber stok yang di-allowlist (`getStockByCode`) yang dapat dipanggil; tidak ada stock-sheet write, tetapi cache side effect internal Apps Script mungkin terjadi.
- Tidak ada panggilan ke jalur write dalam semua skenario tes.
- Payload invalid ditolak sebelum pembacaan stok.
- Timeout/error sumber menghasilkan UNVERIFIABLE.
- Request ID identik + payload identik idempotent; ID identik + payload berbeda menghasilkan conflict.
- D1 append-only trigger menolak UPDATE/DELETE.
- Semua tes Worker, agent, lint, dan build lulus.
- PR tidak merge dan tidak deploy ke produksi pada fase ini.

## Risiko dan hal yang belum terverifikasi

- Repo `Code.gs` root yang diperiksa masih berlabel V6.6.5; tidak dibuktikan identik dengan backend Apps Script produksi yang dilaporkan pengguna.
- Wrangler repo memiliki D1 binding `DB`, tetapi skema D1 live belum dibaca; migration hanya boleh dijalankan pada preview yang terisolasi setelah verifikasi.
- Apps Script `getStockByCode` saat ini mengembalikan `stockAkhir` yang melalui `clampStockToZero_`; Shadow Engine akan menandai nilai non-numeric/missing sebagai UNVERIFIABLE, tetapi tidak dapat mengobservasi nilai negatif yang sudah dipotong oleh sumber tersebut.
- Endpoint memakai gateway baca Apps Script yang sudah ada; token upstream masih dikirim sebagai query parameter oleh jalur Worker lama. Itu dicatat sebagai pekerjaan hardening terpisah dan tidak diubah pada fitur ini.
