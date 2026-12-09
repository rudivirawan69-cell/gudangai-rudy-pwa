import { Home, SearchX } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <main className="relative isolate flex min-h-screen items-center justify-center overflow-hidden bg-[var(--bg-muted,#eef3f8)] px-5 py-12 text-center">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(14,116,144,.14),transparent_60%)]" aria-hidden="true" />
      <section className="relative w-full max-w-md rounded-3xl border border-[var(--border,#dbe4ec)] bg-[var(--bg-elevated,#fff)] p-7 shadow-xl">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-[var(--accent-soft,rgba(14,116,144,.12))] text-[var(--accent,#0e7490)]">
          <SearchX className="h-8 w-8" aria-hidden="true" />
        </div>
        <p className="mt-5 text-xs font-black tracking-[.22em] text-[var(--accent,#0e7490)]">GUDANGAI RUDY</p>
        <p className="mt-2 text-6xl font-black tracking-tight text-[var(--text-main,#10232b)]">404</p>
        <h1 className="mt-3 text-xl font-extrabold text-[var(--text-main,#10232b)]">Halaman tidak ditemukan</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted,#64748b)]">Alamat yang Anda buka tidak tersedia atau sudah dipindahkan. Periksa kembali tautan yang dibagikan.</p>
        <a href="/" className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent,#0e7490)] px-4 text-sm font-extrabold text-white shadow-lg transition hover:brightness-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent,#0e7490)]">
          <Home className="h-4 w-4" aria-hidden="true" />
          Kembali ke Beranda
        </a>
      </section>
    </main>
  );
}
