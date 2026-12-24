import { useCallback, useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { ArrowLeft, ArrowLeftRight, CheckCheck, CheckCircle2, Clock3, Download, Loader2, RefreshCw, Search, XCircle } from 'lucide-react';
import { computeMutationMetrics, exportMutationHistoryCsv, fetchMutationHistory, updateMutationStatus } from '../data/mutationHistoryApi';
import { createHoldMutationApi } from '../data/holdMutationApi';
import MutasiHoldRiwayatPanel from './MutasiHoldRiwayatPanel';
import './MutationHistoryDashboard.css';
import { readStoredSession, refreshSupabaseSession, restoreSupabaseSession } from '../data/supabaseAuth';
import { getPendingQueue, syncPendingQueue } from '../data/api';

const STATUSES = ['DRAFT', 'APPROVED', 'EXECUTED', 'REJECTED', 'EXPIRED'];
const SOURCES = ['HOLD', 'REBALANCE', 'MANUAL', 'AGENT'];
const STATUS_LABEL = { DRAFT: 'Draft', APPROVED: 'Disetujui', EXECUTED: 'Dieksekusi', REJECTED: 'Ditolak', EXPIRED: 'Kedaluwarsa' };
const STATUS_STYLE = {
  DRAFT: 'bg-amber-50 text-amber-800 border-amber-200',
  APPROVED: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  EXECUTED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-800 border-red-200',
  EXPIRED: 'bg-slate-100 text-slate-700 border-slate-200',
};
const SOURCE_LABEL = { HOLD: 'HOLD Otomatis', REBALANCE: 'Rebalance Stok', MANUAL: 'Manual Operator', AGENT: 'Agent Rubee' };

function formatWIB(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '—';
  return `${new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta' }).format(date)} WIB`;
}

function readPendingMutationPairs() {
  const groups = new Map();
  for (const entry of getPendingQueue()) {
    for (const item of entry.items || []) {
      const pairId = String(entry.pairedMutationId || item.pairedMutationId || '').trim();
      if (!pairId) continue;
      if (!groups.has(pairId)) groups.set(pairId, []);
      groups.get(pairId).push({ ...item, type: entry.type, entity: entry.entity, tanggal: entry.tanggal });
    }
  }
  return Array.from(groups.entries()).map(([pairId, items]) => {
    const source = items.find((item) => ['keluar', 'barangkeluar'].includes(String(item.type || '').toLowerCase()));
    const target = items.find((item) => ['masuk', 'barangmasuk'].includes(String(item.type || '').toLowerCase()));
    const valid = items.length === 2 && source && target
      && ['CV', 'PT'].includes(String(source.entity || '').toUpperCase())
      && ['CV', 'PT'].includes(String(target.entity || '').toUpperCase())
      && String(source.entity || '').toUpperCase() !== String(target.entity || '').toUpperCase()
      && Number(source.qty) > 0 && Number(source.qty) === Number(target.qty)
      && String(source.satuan || '').trim().toLowerCase() === String(target.satuan || '').trim().toLowerCase()
      && String(source.kode || '').trim() && String(target.kode || '').trim()
      && String(source.tanggal || '') === String(target.tanggal || '');
    return { pairId, items, source, target, valid };
  });
}
export default function MutationHistoryDashboard({ onBack, view = 'mutasi' }) {
  const [status, setStatus] = useState('ALL');
  const [source, setSource] = useState('ALL');
  const [direction, setDirection] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');
  const [actionError, setActionError] = useState('');
  const [pendingPairs, setPendingPairs] = useState(() => readPendingMutationPairs());
  const [pairBusyId, setPairBusyId] = useState('');
  const [pairActionError, setPairActionError] = useState('');
  const refreshPendingPairs = useCallback(() => setPendingPairs(readPendingMutationPairs()), []);
  useEffect(() => {
    refreshPendingPairs();
    window.addEventListener('gudangai-queue-changed', refreshPendingPairs);
    return () => window.removeEventListener('gudangai-queue-changed', refreshPendingPairs);
  }, [refreshPendingPairs]);

  async function executeQueuedPair(pair) {
    if (!pair?.valid || pairBusyId) return;
    setPairBusyId(pair.pairId);
    setPairActionError('');
    try {
      const result = await syncPendingQueue({ clientItemIds: pair.items.map((item) => String(item.clientItemId)), includePairedMutations: true });
      refreshPendingPairs();
      if (result.failed > 0 || result.synced < 2) setPairActionError('Mutasi belum terkonfirmasi pada kedua sisi. Periksa status antrean dan read-back sebelum mencoba lagi.');
    } catch (error) {
      setPairActionError(error?.message || 'Mutasi gagal diproses. Kedua sisi tetap dipertahankan untuk rekonsiliasi.');
    } finally { setPairBusyId(''); }
  }
  const filters = useMemo(() => ({ status, source, direction, fromDate, toDate, search }), [status, source, direction, fromDate, toDate, search]);
  const { data, error, isLoading, mutate } = useSWR(['mutation-history', filters], ([, query]) => fetchMutationHistory(query), { revalidateOnFocus: false });
  const items = data?.items || [];
  const metrics = useMemo(() => computeMutationMetrics(items), [items]);
  const maxTrend = Math.max(1, ...metrics.trend7Days.map((day) => Math.max(day.cvToPt, day.ptToCv)));

  const holdApi = useMemo(
    () =>
      createHoldMutationApi({
        endpointUrl: '/api/front',
        getAuthHeaders: async ({ forceRefresh = false } = {}) => {
          let session = readStoredSession();
          if (forceRefresh) {
            session = session?.refresh_token
              ? await refreshSupabaseSession(session.refresh_token)
              : await restoreSupabaseSession();
          } else if (!session?.access_token || Number(session.expires_at || 0) * 1000 <= Date.now() + 60_000) {
            session = await restoreSupabaseSession();
          }
          if (!session?.access_token) {
            throw Object.assign(new Error('Login Supabase diperlukan untuk antrean HOLD/Mutasi.'), { code: 'AUTH_REQUIRED' });
          }
          return { Authorization: `Bearer ${session.access_token}` };
        },
        defaultOperator: '',
      }),
    []
  );

  async function changeStatus(row, nextStatus) {
    if (!row?.id || busyId) return;
    let reason = row.reason || '';
    if (nextStatus === 'REJECTED') {
      const input = window.prompt('Alasan menolak draft mutasi:', reason);
      if (input === null) return;
      reason = input.trim();
    }
    setBusyId(row.id);
    setActionError('');
    try {
      await updateMutationStatus({ id: row.id, status: nextStatus, reason });
      await mutate();
    } catch (err) {
      setActionError(err?.message || 'Gagal memperbarui status mutasi.');
    } finally {
      setBusyId('');
    }
  }

  if (view === 'hold') {
    return (
      <section className="ui-page-root mh-dashboard mx-auto w-full max-w-6xl space-y-4 px-3 pb-24 pt-4 sm:px-5" aria-labelledby="hold-queue-title">
        <header className="flex items-center gap-3">
          {onBack && <button type="button" onClick={onBack} aria-label="Kembali" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600"><ArrowLeft className="h-5 w-5" /></button>}
          <div className="min-w-0 flex-1">
            <h1 id="hold-queue-title" className="text-base font-extrabold text-slate-900">Antrean HOLD Independen</h1>
            <p className="text-xs leading-relaxed text-slate-600">HOLD tanpa pasangan resmi pada kolom H:I. Realisasi hanya berjalan jika stok live cukup dan read-back transaksi terverifikasi.</p>
          </div>
        </header>
        <MutasiHoldRiwayatPanel api={holdApi} operator="" laneFilter="holdIndependen" />
      </section>
    );
  }

  return (
    <section className="mh-dashboard mx-auto w-full max-w-6xl space-y-4 px-3 pb-24 pt-4 sm:px-5" aria-labelledby="mutation-history-title">
      <section className="space-y-3 rounded-xl border border-cyan-200 bg-cyan-50/60 p-3" aria-label="Pasangan mutasi menunggu proses">
        <div><h2 className="text-sm font-extrabold text-slate-900">Pasangan Mutasi Siap Diproses</h2><p className="text-xs leading-relaxed text-slate-600">Qty mengikuti keputusan operator. Proses hanya CV ↔ PT di Gudang Depan; kedua sisi wajib terverifikasi.</p></div>
        {pairActionError && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{pairActionError}</p>}
        {pendingPairs.length === 0 ? <p className="text-xs text-slate-600">Tidak ada pasangan mutasi lokal yang menunggu proses.</p> : pendingPairs.map((pair) => (
          <article key={pair.pairId} className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-bold text-slate-900">{pair.source?.nama || pair.source?.kode || "Barang"}</p><p className="text-xs text-slate-600">{pair.source?.entity || "—"} → {pair.target?.entity || "—"} · {pair.source?.kode || "—"} → {pair.target?.kode || "—"}</p><p className="text-xs text-slate-600">Tanggal {pair.source?.tanggal || "—"} · {pair.valid ? "Pasangan lengkap" : "Pasangan tidak valid — perlu rekonsiliasi"}</p></div><div className="shrink-0 text-right"><p className="text-lg font-black tabular-nums text-slate-900">{Number(pair.source?.qty || 0).toLocaleString("id-ID")}</p><p className="text-xs text-slate-600">{pair.source?.satuan || ""}</p></div></div>
            <button type="button" disabled={!pair.valid || Boolean(pairBusyId)} onClick={() => void executeQueuedPair(pair)} className="mt-3 min-h-11 w-full rounded-lg bg-cyan-700 px-3 text-xs font-bold text-white disabled:opacity-50">{pairBusyId === pair.pairId ? "Memproses & memverifikasi…" : "Proses Mutasi CV ↔ PT"}</button>
          </article>
        ))}
      </section>
      <header className="flex items-center gap-3">
        {onBack && <button type="button" onClick={onBack} aria-label="Kembali" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600"><ArrowLeft className="h-5 w-5" /></button>}
        <div className="min-w-0 flex-1">
          <h1 id="mutation-history-title" className="flex items-center gap-2 text-base font-extrabold text-slate-900"><ArrowLeftRight className="page-title-icon h-5 w-5 text-cyan-700" />Riwayat Mutasi</h1>
          <p className="text-xs leading-relaxed text-slate-600">Catatan per akun dari Supabase. Perubahan status tidak menulis transaksi stok.</p>
        </div>
        <button type="button" onClick={() => exportMutationHistoryCsv(items)} disabled={!items.length} className="flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 disabled:opacity-40"><Download className="h-4 w-4" />CSV</button>
        <button type="button" onClick={() => void mutate()} disabled={isLoading} aria-label="Muat ulang" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-200 bg-cyan-50 text-cyan-800 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} /></button>
      </header>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Ringkasan riwayat mutasi">
        {[['Total', metrics.total, 'bg-white text-slate-900 border-slate-200'], ['Menunggu', metrics.draft + metrics.approved, 'bg-amber-50 text-amber-900 border-amber-200'], ['Dieksekusi', metrics.executed, 'bg-emerald-50 text-emerald-900 border-emerald-200'], ['Dari HOLD', metrics.fromHold, 'bg-cyan-50 text-cyan-900 border-cyan-200']].map(([label, value, style]) => (
          <article key={label} className={`rounded-xl border p-3 ${style}`}><p className="text-[11px] font-bold uppercase tracking-wide opacity-75">{label}</p><p className="mt-1 text-2xl font-black tabular-nums">{value}</p></article>
        ))}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-3" aria-label="Tren mutasi tujuh hari">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="text-sm font-extrabold text-slate-900">Tren Qty 7 Hari</h2><p className="text-xs leading-relaxed text-slate-600">CV → PT {metrics.cvToPtQty.toLocaleString('id-ID')} · PT → CV {metrics.ptToCvQty.toLocaleString('id-ID')}</p></div>
          <p className="text-[11px] font-semibold text-slate-600">Semua status · zona WIB</p>
        </div>
        <div className="flex h-32 items-end gap-2 border-b border-slate-200 px-1" role="img" aria-label="Grafik batang jumlah mutasi per hari">
          {metrics.trend7Days.map((day) => <div key={day.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
            <div className="flex h-24 w-full items-end justify-center gap-1">
              <span title={`CV ke PT ${day.cvToPt}`} className="w-3 max-w-[40%] rounded-t bg-teal-600" style={{ height: `${Math.max(2, day.cvToPt / maxTrend * 90)}%` }} />
              <span title={`PT ke CV ${day.ptToCv}`} className="w-3 max-w-[40%] rounded-t bg-amber-500" style={{ height: `${Math.max(2, day.ptToCv / maxTrend * 90)}%` }} />
            </div><span className="truncate text-[10px] text-slate-600">{day.label}</span>
          </div>)}
        </div>
        <p className="mt-2 text-[11px] text-slate-600"><span className="font-bold text-teal-700">CV → PT</span><span className="px-2">·</span><span className="font-bold text-amber-700">PT → CV</span></p>
      </section>

      <section className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Filter riwayat mutasi">
        <label className="relative sm:col-span-2"><span className="sr-only">Cari barang atau kode</span><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama atau kode barang" className="min-h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-sm text-slate-800" /></label>
        <label><span className="sr-only">Filter status</span><select value={status} onChange={(event) => setStatus(event.target.value)} className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"><option value="ALL">Semua status</option>{STATUSES.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label><span className="sr-only">Filter sumber</span><select value={source} onChange={(event) => setSource(event.target.value)} className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"><option value="ALL">Semua sumber</option>{SOURCES.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label><span className="sr-only">Filter arah</span><select value={direction} onChange={(event) => setDirection(event.target.value)} className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"><option value="ALL">Semua arah</option><option value="CV_TO_PT">CV → PT</option><option value="PT_TO_CV">PT → CV</option></select></label>
        <label><span className="sr-only">Dari tanggal</span><input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} className="min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-700" /></label>
        <label><span className="sr-only">Sampai tanggal</span><input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} className="min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm text-slate-700" /></label>
      </section>

      {(error || actionError) && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{actionError || error.message}</p>}
      {isLoading ? <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" />Memuat riwayat…</div> : !items.length ? <div className="rounded-xl border border-slate-200 bg-white p-8 text-center"><ArrowLeftRight className="mx-auto mb-2 h-8 w-8 text-slate-400" /><h2 className="text-sm font-bold text-slate-800">Belum ada riwayat mutasi</h2><p className="mt-1 text-sm leading-relaxed text-slate-600">Catatan muncul setelah draft mutasi berhasil dibuat dari antrian HOLD.</p></div> : (
        <section className="space-y-2" aria-label="Daftar mutasi">
          {items.map((row) => {
            const current = String(row.status || 'DRAFT').toUpperCase();
            const allowApproval = current === 'DRAFT';
            const allowExecutionMark = current === 'APPROVED';
            return <article key={row.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="mb-1 flex flex-wrap items-center gap-1.5"><span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_STYLE[current] || STATUS_STYLE.DRAFT}`}>{STATUS_LABEL[current] || current}</span><span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">{row.from_entity} → {row.to_entity}</span><span className="rounded bg-cyan-50 px-2 py-0.5 text-[10px] font-semibold text-cyan-800">{SOURCE_LABEL[row.source] || row.source}</span></div>
                  <h3 className="truncate text-sm font-extrabold text-slate-900">{row.item_name}</h3><p className="text-xs leading-relaxed text-slate-600">{row.from_code || '—'} → {row.to_code || '—'} · {formatWIB(row.created_at)}</p>
                </div>
                <div className="shrink-0 text-right"><p className="text-lg font-black tabular-nums text-slate-900">{Number(row.qty).toLocaleString('id-ID')}</p><p className="text-xs text-slate-600">{row.unit || 'Pack'}</p></div>
              </div>
              {row.reason && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700">{row.reason}</p>}
              {(allowApproval || allowExecutionMark) && <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                {allowApproval && <button type="button" disabled={Boolean(busyId)} onClick={() => void changeStatus(row, 'APPROVED')} className="flex min-h-10 items-center gap-1.5 rounded-lg bg-cyan-700 px-3 text-xs font-bold text-white disabled:opacity-50"><CheckCheck className="h-4 w-4" />Setujui draft</button>}
                {allowExecutionMark && <button type="button" disabled={Boolean(busyId)} onClick={() => void changeStatus(row, 'EXECUTED')} className="flex min-h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white disabled:opacity-50"><CheckCircle2 className="h-4 w-4" />Tandai selesai manual</button>}
                <button type="button" disabled={Boolean(busyId)} onClick={() => void changeStatus(row, 'REJECTED')} className="flex min-h-10 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-800 disabled:opacity-50"><XCircle className="h-4 w-4" />Tolak</button>
                {busyId === row.id && <span className="flex items-center gap-1 text-xs text-slate-600"><Clock3 className="h-3.5 w-3.5" />Menyimpan…</span>}
              </div>}
              {current === 'APPROVED' && <p className="text-xs leading-relaxed text-slate-600">Status ini hanya mencatat persetujuan; mutasi stok tetap perlu dicatat dan diverifikasi terpisah.</p>}
            </article>;
          })}
        </section>
      )}

      <div className="mt-6 space-y-2">
        <h2 className="px-1 text-sm font-extrabold text-slate-900">Antrean HOLD &amp; Mutasi (Sheets)</h2>
        <p className="px-1 text-xs leading-relaxed text-slate-600">
          Sumber kebenaran: tab RIWAYAT HOLD &amp; MUTASI · chunk 50 · qty bebas operator · idempoten via pairId/eventId.
        </p>
        <MutasiHoldRiwayatPanel api={holdApi} operator="" laneFilter="holdMutasi" />
      </div>
    </section>
  );
}
