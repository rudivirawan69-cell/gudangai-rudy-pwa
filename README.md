# GudangAI RUDY PWA

Dashboard stok & operasional Cold Storage Nasi Goreng 69.

## Setup Lokal

```bash
npm install
npm run dev
```

## Deploy Google Apps Script

1. Buka [script.google.com](https://script.google.com)
2. Buat project baru, paste isi `Code.gs`
3. Deploy → New deployment → Web app
   - Execute as: Me
   - Who has access: Anyone
4. Salin URL web app
5. Di aplikasi (halaman Atur / Settings) → paste URL tersebut → Uji Koneksi

Spreadsheet ID yang digunakan: `1YAJKGm5JHQH_eYrDMeZEorfGTHhHxu9L4t4pYp7rqww`

> **Catatan keamanan**: Pastikan spreadsheet di Google Drive tetap berstatus private (bukan "Anyone with the link"). ID saja tidak memberikan akses tanpa permission yang tepat.

## Vercel

Project sudah disiapkan. Setelah semua file ter-push, hubungkan repo di Vercel Dashboard jika belum otomatis.

## Autentikasi

Aplikasi menggunakan Supabase Auth (email + password). Tidak ada kredensial default yang dipublikasikan. Untuk pengembangan lokal, konfigurasi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY` sesuai environment Anda.


## Smoke test endpoint Worker (read-only)

Jalankan pemeriksaan endpoint canonical tanpa kredensial:

```bash
npm run smoke:endpoint
```

Target default adalah Worker canonical `https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev`. Untuk target lain, gunakan `BASE_URL=https://host npm run smoke:endpoint`. Secara default, pemeriksaan preflight memastikan `https://nasgor69.com`, `https://app.nasgor69.com`, dan `https://www.nasgor69.com` masing-masing menerima `Access-Control-Allow-Origin` yang sama persis dengan origin permintaan. Daftar origin uji dapat dioverride melalui `CORS_ALLOWED_ORIGINS` (pisahkan dengan koma). Worker juga menggabungkan tiga origin resmi tersebut dengan nilai dashboard `ALLOWED_ORIGINS`, sehingga konfigurasi `keep_vars=true` tidak menghalangi domain resmi saat nilai dashboard masih tertinggal.

Pemeriksaan hanya menggunakan GET dan OPTIONS. Tidak ada token, mutasi gudang, deploy, atau pengaktifan tracing. Waktu `/api/mutation-history` tanpa autentikasi hanya mengukur jalur publik/auth-gate; jangan ditafsirkan sebagai latensi D1 atau Supabase. Hasil mencantumkan waktu per request dan tidak menggabungkan endpoint yang berbeda menjadi satu angka rata-rata.
