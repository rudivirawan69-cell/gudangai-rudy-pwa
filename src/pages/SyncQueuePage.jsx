import { useState, useEffect, useCallback, useMemo, memo, startTransition, useRef } from 'react';
import {
  getPendingQueue,
  callBackendAction,
  claimPendingAutoSend,
  completePendingAutoSend,
  releasePendingAutoSend,
  syncPendingQueue,
  resolvePendingItem,
  verifyPendingItem,
  updatePendingItemStates,
  removePendingByClientIds,
  saveToHistory,
  getWriteCircuitState,
  fetchStock,
  callBackendAction,
} from '../data/api';
import {
  ArrowLeft,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ClipboardList,
  ShieldCheck,
  ClipboardCheck,
  Trash2,
  Send,
  RefreshCw,
  ArrowLeftRight,
} from 'lucide-react';
import { buildHoldMutationOption } from '../ai/mutationAdvisor';
import { readStoredSession, restoreSupabaseSession } from '../data/supabaseAuth';
import { stageAgentMutationDraft } from '../data/mutationDrafts';
import { recordMutationHistory } from '../data/mutationHistoryApi';

/** UI pagination window only (15 rows); API write chunks are sequential and default to 25 (hard cap 50). */
const BATCH = 15;
/** Batas konkureni read-back agar tidak membanjiri gateway. */
const VERIFY_CONCURRENCY = 5;

function formatHoldTimestamp(value) {
  if (!value) return '';
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return raw;
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date) + ' WIB';
}

const TYPE_LABEL = {
  masuk: 'Barang Masuk',
  barangMasuk: 'Barang Masuk',
  keluar: 'Barang Keluar',
  barangKeluar: 'Barang Keluar',
  rusak: 'Barang Rusak',
  barangRusak: 'Barang Rusak',
};

function flattenQueue(queue) {
  const rows = [];
  for (const entry of queue || []) {
    const type = entry.type || 'masuk';
    const entity = entry.entity || '';
    const tanggal = entry.tanggal || '';
    const entryId = entry.id || '';
    const items = entry.items || [];
    for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
      const it = items[itemIndex];
      const stableFallbackKey = [entryId || type, entity, tanggal, itemIndex, it.kode || 'item'].join('-');
      rows.push({
        key: it.clientItemId || stableFallbackKey,
        clientItemId: it.clientItemId,
        kode: it.kode || '',
        nama: it.nama || '',
        qty: Number(it.qty) || 0,
        satuan: it.satuan || '',
        lastError: it.lastError || it.error || entry.lastError || entry.error || '',
        keterangan: it.keterangan || '',
        type,
        entity,
        tanggal,
        createdAt: it.createdAt || it.created_at || entry.createdAt || entry.created_at || entry.updatedAt || entry.updated_at || '',
        entryId,
        pairedMutationId: it.pairedMutationId || entry.pairedMutationId || null,
        mutationSide: it.mutationSide || entry.mutationSide || null,
        holdStagePending: !!it.holdStagePending,
        preflightBlocked: !!it.preflightBlocked,
        holdLane: it.holdLane || '',
        partnerCode: it.partnerCode || '',
        partnerEntity: it.partnerEntity || '',
        queueStatus: String(entry.status || '').toUpperCase() === 'PENDING_VERIFY' || String(it.queueStatus || '').toUpperCase() === 'PENDING_VERIFY' ? 'PENDING_VERIFY' : it.queueStatus || entry.status || 'PENDING_REVIEW',
        autoSendRequested: !!entry.autoSendRequested,
        mutationRecommendation: it.mutationRecommendation || null,
        transactionId: it.transactionId || entry.transactionId || '',
        nonce: it.nonce || entry.nonce || '',
      });
    }
  }
  return rows;
}

function summarizeRows(rows) {
  const map = new Map();
  for (const row of rows || []) {
    const name = row.nama || row.kode || 'Tanpa nama';
    const key = [row.type || 'masuk', String(row.entity || '').toUpperCase(), name, row.tanggal || ''].join('|');
    const prev = map.get(key);
    if (prev) {
      prev.qty += Number(row.qty) || 0;
      prev.count += 1;
      if (row.clientItemId) prev.clientItemIds.push(row.clientItemId);
    } else {
      map.set(key, {
        ...row,
        nama: name,
        entity: String(row.entity || '').toUpperCase(),
        qty: Number(row.qty) || 0,
        count: 1,
        clientItemIds: row.clientItemId ? [row.clientItemId] : [],
      });
    }
  }
  return Array.from(map.values());
}

const QUEUE_STATUS_LABEL = {
  HOLD: 'Ditahan — perlu input manual',
  PENDING_VERIFY: 'Perlu verifikasi',
  PENDING_REVIEW: 'Menunggu klasifikasi',
  READY_TO_SEND: 'Lolos preflight — siap kirim',
  FAILED: 'Gagal kirim',
  ERROR: 'Gagal kirim',
  RETRY: 'Perlu kirim ulang',
  NEEDS_ATTENTION: 'Perlu perhatian',
  HOLD_STAGING: 'Mencatat HOLD — menunggu verifikasi',
};

const QueueItem = memo(function QueueItem({ row, onVerify, onRetry, onResolveAttention, onRemove, onManualResolve, onStageManualHold, syncing, mutationOption, stockSnapshot, onStageMutation }) {
  const verify = useCallback(() => onVerify(row), [onVerify, row]);
  const remove = useCallback(() => onRemove(row.clientItemId), [onRemove, row.clientItemId]);
  const manualResolve = useCallback(() => onManualResolve(row), [onManualResolve, row]);
  const retryItem = useCallback(() => onRetry?.(row), [onRetry, row]);
  const serverRec = row.mutationRecommendation || null;
  const statusLabel = QUEUE_STATUS_LABEL[String(row.queueStatus || '').toUpperCase()] || String(row.queueStatus || 'Status belum diketahui').replaceAll('_', ' ');
  const normalizedStatus = String(row.queueStatus || '').toUpperCase();
  const isPairedMutation = !!row.pairedMutationId;
  const requiresVerification = ['PENDING_VERIFY', 'HOLD_STAGING', 'NEEDS_ATTENTION'].includes(normalizedStatus);
  return (
    <div className="sq-item sq-queue-item rounded-2xl bg-white border border-slate-200 shadow-sm p-4">
      <div className="flex flex-col items-center text-center gap-2.5">
        <div className="w-full min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="sq-chip sq-chip--neutral text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{TYPE_LABEL[row.type] || row.type}</span>
            <span className="sq-chip sq-chip--accent text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-700 border border-cyan-100">{row.entity || '—'}</span>
            {row.tanggal ? <span className="sq-item-date text-[10px] text-slate-400">{row.tanggal}</span> : null}
            <span className={`sq-status-chip text-[10px] font-semibold px-1.5 py-0.5 rounded ${requiresVerification || normalizedStatus === 'HOLD' ? 'sq-status-chip--warning bg-amber-100 text-amber-800' : normalizedStatus === 'FAILED' || normalizedStatus === 'ERROR' || normalizedStatus === 'NEEDS_ATTENTION' ? 'sq-status-chip--danger bg-red-100 text-red-800' : 'sq-status-chip--neutral bg-slate-100 text-slate-700'}`}>{isPairedMutation ? 'Proses di menu Mutasi' : statusLabel}</span>
          </div>
          <p className="sq-item-name mt-1 text-base font-bold text-slate-900">{row.nama || row.kode}</p>
          <p className="sq-item-qty-label mt-1 text-sm font-semibold text-slate-600">Qty: <span className="sq-item-qty-value text-slate-900 tabular-nums">{row.qty}</span></p>
                {normalizedStatus === 'NEEDS_ATTENTION' && row.preflightBlocked === true && !isPairedMutation && (
                  <div className="sq-surface sq-status--warning mt-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-left text-xs text-amber-950" role="status" aria-label="Pemulihan stock race">
                    <p className="font-extrabold">STOK BERUBAH · PERLU TINDAKAN OPERATOR</p>
                    <p className="mt-1">Permintaan asli: <b>{row.qty} {row.satuan || ''}</b>. Stok terakhir yang terbaca: <b>{stockSnapshot && Number.isFinite(Number(stockSnapshot.stockAkhir ?? stockSnapshot.stok)) ? Number(stockSnapshot.stockAkhir ?? stockSnapshot.stok) : 'Belum terverifikasi'}</b>.</p>
                    <p className="mt-1">HOLD hanya dicatat setelah pemeriksaan stok live dan read-back backend. Seluruh qty asli dipindahkan; tidak ada pemecahan qty.</p>
                    <button type="button" onClick={() => onStageManualHold?.(row)} disabled={syncing || !row.clientItemId} className="sq-action sq-action--primary mt-2 w-full min-h-11 px-3 py-2 rounded-xl bg-amber-700 text-white text-xs font-bold disabled:opacity-50">Pindahkan seluruh qty ke HOLD</button>
                  </div>
                )}
                {normalizedStatus === 'HOLD' && (
            <div className="sq-surface sq-status--warning mt-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-left text-xs text-amber-950" role="status" aria-label="Laporan transaksi HOLD">
              <p className="font-extrabold">LAPORAN HOLD · STOK TIDAK CUKUP</p>
              <p className="mt-1 break-words">Barang: <b>{row.nama || '—'}</b> · Kode: <b>{row.kode || '—'}</b></p>
              <p className="mt-1">Entitas: <b>{row.entity || '—'}</b> · Diminta: <b>{row.qty} {row.satuan || ''}</b> · Waktu kejadian: <b>{formatHoldTimestamp(row.createdAt) || row.tanggal || 'Tidak tersedia'}</b></p>
              <p className="mt-1">Stok aktual {row.entity}: <b>{stockSnapshot && Number.isFinite(Number(stockSnapshot.stockAkhir ?? stockSnapshot.stok)) ? Number(stockSnapshot.stockAkhir ?? stockSnapshot.stok) + ' ' + (stockSnapshot.satuan || row.satuan || '') : 'Belum dapat diverifikasi'}</b> · Diminta: <b>{row.qty} {row.satuan || ''}</b>.</p>
              <p className="mt-1">Alasan: {row.lastError || 'Stok tersedia pada entitas sumber lebih kecil daripada kuantitas yang diminta.'}</p>
              {serverRec?.status === 'BLOCKED_IDENTITY_REVIEW' ? (
                <p className="mt-1 font-semibold text-red-800">DITAHAN (Tinjau Identitas): {serverRec.reason || serverRec.blockedReason || 'Pasangan sedang ditinjau'}{serverRec.kodePengirim ? ` (${serverRec.kodePengirim})` : ''}.</p>
              ) : mutationOption ? (
                <>
                  <p className="mt-1">Stok aktual {row.entity}: <b>{mutationOption.currentStock} {mutationOption.satuan}</b> · Kurang: <b>{Math.max(0, Number(row.qty || 0) - mutationOption.currentStock)} {mutationOption.satuan}</b>.</p>
                  <p className="mt-1">Pasangan resmi H:I: {mutationOption.fromEntity} ({mutationOption.fromKode}) memiliki stok live <b>{mutationOption.partnerStock} {mutationOption.satuan}</b>. Jumlah mutasi ditentukan operator setelah pemeriksaan.</p>
                  <button type="button" onClick={() => onStageMutation?.(row, mutationOption)} disabled={syncing} title="Ajukan draft mutasi untuk ditinjau operator" className="sq-action sq-action--primary mt-2 w-full min-h-11 px-3 py-2 rounded-xl bg-cyan-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"><ArrowLeftRight className="w-3.5 h-3.5" />Ajukan Mutasi {mutationOption.fromEntity} → {mutationOption.toEntity} (qty bebas operator)</button>
                </>
              ) : serverRec?.available === true && serverRec?.kodePengirim ? (
                <p className="mt-1 font-semibold text-emerald-900">Pasangan resmi tersedia: <b>{serverRec.dariEntitas} ({serverRec.kodePengirim}) → {serverRec.keEntitas} ({serverRec.kodePenerima})</b> · Keterangan otomatis: {serverRec.defaultKeteranganKeluar} / {serverRec.defaultKeteranganMasuk}.</p>
              ) : (
                <p className="mt-1 font-semibold">Tidak ada rekomendasi mutasi: pasangan SKU resmi belum cocok, sedang ditinjau, atau stok live belum memenuhi syarat.</p>
              )}
            </div>
          )}
    <div className={`mt-3 grid gap-2 ${requiresVerification ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
            <button type="button" onClick={verify} disabled={syncing || isPairedMutation} title={isPairedMutation ? 'Pasangan mutasi harus diverifikasi bersama dari menu Mutasi.' : 'Verifikasi transaksi di server.'} className="sq-action sq-action--verify min-h-14 px-2 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold leading-tight flex flex-col items-center justify-center gap-1 disabled:opacity-50"><ShieldCheck className="w-4 h-4" />Verifikasi server</button>
            {requiresVerification && normalizedStatus !== 'NEEDS_ATTENTION' && !isPairedMutation && (
              <button type="button" onClick={retryItem} disabled={syncing || !row.clientItemId} title="Cek read-back dulu; bila belum tertulis di Spreadsheet, kirim ulang dengan ID yang sama." className="sq-action sq-action--primary min-h-14 px-2 py-2 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-800 text-xs font-bold leading-tight flex flex-col items-center justify-center gap-1 disabled:opacity-50"><RefreshCw className="w-4 h-4" />Kirim ulang aman</button>
            )}
            {normalizedStatus === 'NEEDS_ATTENTION' && ['keluar', 'barangkeluar'].includes(String(row.type || '').toLowerCase()) && !isPairedMutation && (
              <button type="button" onClick={() => onResolveAttention?.(row)} disabled={syncing || !row.clientItemId}
                title="Baca stok live. Jika kurang, seluruh qty dipindahkan ke HOLD; jika cukup, transaksi bersih dapat dikirim."
                className="sq-action sq-action--primary min-h-14 px-2 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold leading-tight flex flex-col items-center justify-center gap-1 disabled:opacity-50">
                <RefreshCw className="w-4 h-4" />Periksa Stok
              </button>
            )}
            <button type="button" onClick={manualResolve} disabled={syncing || !row.clientItemId || isPairedMutation} title={isPairedMutation ? 'Pasangan mutasi tidak boleh dikonfirmasi satu sisi dari Sinkronisasi.' : 'Pastikan transaksi sudah tercatat pada spreadsheet utama.'} className="sq-action sq-action--manual min-h-14 px-2 py-2 rounded-xl bg-violet-50 border border-violet-200 text-violet-800 text-xs font-bold leading-tight flex flex-col items-center justify-center gap-1 disabled:opacity-50"><ClipboardCheck className="w-4 h-4" />Konfirmasi manual</button>
            <button type="button" onClick={remove} disabled={syncing || requiresVerification || isPairedMutation} title={isPairedMutation ? 'Pasangan mutasi dikelola dari menu Mutasi agar kedua sisi tetap berpasangan.' : requiresVerification ? 'Verifikasi server terlebih dahulu sebelum menghapus item dengan status belum pasti.' : 'Hapus item lokal dari antrean.'} className="sq-action sq-action--danger min-h-14 px-2 py-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold leading-tight flex flex-col items-center justify-center gap-1 disabled:cursor-not-allowed disabled:opacity-50"><Trash2 className="w-4 h-4" />Hapus</button>
          </div>
        </div>
      </div>
    </div>
  );
});

/**
 * Jalankan tugas async dengan batas konkureni.
 * @param {Array} items
 * @param {number} limit
 * @param {(item: any, index: number) => Promise<any>} worker
 */
async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const i = nextIndex++;
      try {
        results[i] = await worker(items[i], i);
      } catch (err) {
        results[i] = { success: false, error: err?.message || 'Gagal' };
      }
    }
  });
  await Promise.all(runners);
  return results;
}

export default function SyncQueuePage({ onBack, onNavigate }) {
  const [rows, setRows] = useState([]);
  const [limit, setLimit] = useState(BATCH);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [progress, setProgress] = useState(null);
  const [circuit, setCircuit] = useState(() => getWriteCircuitState());
  const [bulkVerifyProgress, setBulkVerifyProgress] = useState(null);
  const [stockItems, setStockItems] = useState([]);
  const bulkRunningRef = useRef(false);

  const refresh = useCallback(() => {
    setRows(flattenQueue(getPendingQueue()));
  }, []);

  const autoSendRunRef = useRef(false);
  const runAutoSend = useCallback(async () => {
    if (autoSendRunRef.current) return;
    const requestedIds = getPendingQueue()
      .filter((entry) => entry.autoSendRequested === true)
      .flatMap((entry) => (entry.items || []).map((item) => String(item.clientItemId || '')).filter(Boolean));
    if (!requestedIds.length) return;
    autoSendRunRef.current = true;
    let claimedIds = [];
    try {
      claimedIds = await claimPendingAutoSend(requestedIds);
      if (!claimedIds.length) return;
      setSyncing(true);
      setResult({ synced: 0, failed: 0, message: `Mengirim otomatis ${claimedIds.length} transaksi bersih melalui BulkTransaction…` });
      const result = await syncPendingQueue({ clientItemIds: claimedIds });
      if (result?.skipped) await releasePendingAutoSend(claimedIds);
      else await completePendingAutoSend(claimedIds);
      setRows(flattenQueue(getPendingQueue()));
      setResult({
        synced: Number(result.synced || 0),
        failed: Number(result.failed || 0),
        skipped: !!result.skipped,
        message: result.skipped
          ? 'Sinkronisasi tertunda. Transaksi tetap aman di antrean; akan dicoba kembali saat koneksi tersedia.'
          : `${Number(result.synced || 0)} transaksi terkonfirmasi · ${flattenQueue(getPendingQueue()).length} masih memerlukan verifikasi.`,
      });
    } catch (error) {
      if (claimedIds.length) await releasePendingAutoSend(claimedIds);
      setError(error?.message || 'Sinkronisasi otomatis gagal. Antrean tetap dipertahankan.');
    } finally {
      setSyncing(false);
      autoSendRunRef.current = false;
    }
  }, []);

  useEffect(() => {
    runAutoSend();
    const onQueueChanged = () => runAutoSend();
    const onOnline = () => runAutoSend();
    window.addEventListener('gudangai-queue-changed', onQueueChanged);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('gudangai-queue-changed', onQueueChanged);
      window.removeEventListener('online', onOnline);
    };
  }, [runAutoSend]);
  useEffect(() => {
    refresh();
    const onQueue = () => refresh();
    const onCircuit = (e) => setCircuit(e.detail || getWriteCircuitState());
    const onProgress = (e) => setProgress(e.detail || null);
    const onAutoSyncStatus = (e) => {
      const detail = e.detail || {};
      if (detail.state === 'started') {
        setSyncing(true);
        setProgress(null);
        setError(null);
        setResult({ synced: 0, failed: 0, message: `Sinkronisasi latar belakang mengambil alih ${detail.count || 0} item dari Input…` });
      } else if (detail.state === 'completed') {
        setRows(flattenQueue(getPendingQueue()));
        setSyncing(false);
        setProgress(null);
        setResult({
          synced: Number(detail.result?.synced || 0),
          failed: Number(detail.result?.failed || 0),
          holdCount: Number(detail.result?.holdCount || 0),
          holdMutasiCount: Number(detail.result?.holdMutasiCount || 0),
          holdIndependenCount: Number(detail.result?.holdIndependenCount || 0),
          skipped: !!detail.result?.skipped,
          message: detail.result?.skipped ? 'Sinkronisasi tertunda. Item tetap aman di antrean.' : `${detail.result?.synced || 0} item terkonfirmasi · ${flattenQueue(getPendingQueue()).length} item masih perlu verifikasi.`,
        });
      } else if (detail.state === 'failed') {
        setSyncing(false);
        setError(detail.error || 'Sinkronisasi latar belakang gagal.');
      }
    };
    window.addEventListener('gudangai-queue-changed', onQueue);
    window.addEventListener('gudangai-circuit', onCircuit);
    window.addEventListener('gudangai-submit-progress', onProgress);
    window.addEventListener('gudangai-auto-sync-status', onAutoSyncStatus);
    try {
      const saved = JSON.parse(localStorage.getItem('gudangai_auto_sync_status_v1') || 'null');
      if (saved && Date.now() - Number(saved.at || 0) < 30 * 60 * 1000) {
        if (saved.state === 'started') {
          setSyncing(true);
          setResult({ synced: 0, failed: 0, message: 'Sinkronisasi otomatis masih berjalan di latar belakang…' });
        } else if (saved.state === 'completed') {
          setResult({
            synced: Number(saved.result?.synced || 0),
            failed: Number(saved.result?.failed || 0),
            holdCount: Number(saved.result?.holdCount || 0),
            holdMutasiCount: Number(saved.result?.holdMutasiCount || 0),
            holdIndependenCount: Number(saved.result?.holdIndependenCount || 0),
            skipped: !!saved.result?.skipped,
            message: saved.result?.skipped ? 'Sinkronisasi tertunda. Item tetap aman di antrean.' : `${saved.result?.synced || 0} item terkonfirmasi. Hasil terbaru sudah diproses.`,
          });
        } else if (saved.state === 'failed') setError(saved.error || 'Sinkronisasi otomatis gagal.');
      }
    } catch (_) {}
    const id = setInterval(() => setCircuit(getWriteCircuitState()), 1000);
    return () => {
      window.removeEventListener('gudangai-queue-changed', onQueue);
      window.removeEventListener('gudangai-circuit', onCircuit);
      window.removeEventListener('gudangai-submit-progress', onProgress);
      window.removeEventListener('gudangai-auto-sync-status', onAutoSyncStatus);
      clearInterval(id);
    };
  }, [refresh]);

  useEffect(() => {
    if (stockItems.length > 0) return;
    const hasHoldOrError = rows.some((r) => {
      const s = String(r.queueStatus || '').toUpperCase();
      return s === 'HOLD' || s === 'FAILED' || s === 'ERROR' || s === 'NEEDS_ATTENTION';
    });
    if (!hasHoldOrError) return;
    fetchStock('ALL', { allowDemo: false })
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.items || res?.data || []);
        if (Array.isArray(list) && list.length > 0) setStockItems(list);
      })
      .catch(() => {});
  }, [rows, stockItems.length]);

  const total = rows.length;
  const verifyCandidates = useMemo(
    () => rows.filter((r) => r.clientItemId && !r.pairedMutationId),
    [rows]
  );
  const pendingVerifyCount = useMemo(
    () => rows.filter((r) => String(r.queueStatus || '').toUpperCase() === 'PENDING_VERIFY').length,
    [rows]
  );
  const visibleRows = useMemo(() => rows.slice(0, limit), [rows, limit]);
  const summaryRows = useMemo(() => summarizeRows(rows), [rows]);
  const visibleSummaryRows = useMemo(() => summaryRows.slice(0, limit), [summaryRows, limit]);
  const loadMore = useCallback(() => startTransition(() => setLimit((n) => n + BATCH)), []);
  useEffect(() => { setLimit(BATCH); }, [total]);

  const handleRemove = useCallback(async (clientItemId) => {
    if (!clientItemId || syncing || bulkRunningRef.current) return;
    try {
      await removePendingByClientIds([clientItemId]);
      setRows((prev) => prev.filter((r) => r.clientItemId !== clientItemId));
      setResult(null);
      setError(null);
    } catch (err) {
      setError(err?.message || 'Antrean belum dapat diubah secara aman.');
    }
  }, [syncing]);

  const handleStageHoldMutation = useCallback(async (row, _option) => {
    if (!row?.clientItemId || syncing || bulkRunningRef.current) return;
    setSyncing(true);
    setError(null);
    setResult(null);
    try {
      let session = readStoredSession();
      if (!session?.access_token || !session?.user?.id) session = await restoreSupabaseSession();
      if (!session?.access_token || !session?.user?.id) throw new Error('Login Supabase diperlukan untuk menyimpan draft mutasi.');
      // Never use the page's cached/demo catalog for a financial stock decision.
      const freshStock = await fetchStock('ALL', { allowDemo: false });
      if (!Array.isArray(freshStock) || freshStock.demo || freshStock.length === 0) throw new Error('Stok live CV/PT tidak tersedia. Draft tidak dibuat.');
      const option = buildHoldMutationOption(row, freshStock);
      if (!option) throw new Error('Pasangan stok live CV/PT tidak memenuhi syarat mutasi.');
      const source = freshStock.find((item) => String(item.entity || item.entitas).toUpperCase() === option.fromEntity && String(item.kode || item.kodeBarang).trim() === option.fromKode);
      const target = freshStock.find((item) => String(item.entity || item.entitas).toUpperCase() === option.toEntity && String(item.kode || item.kodeBarang).trim() === option.toKode);
      if (!source || !target) throw new Error('SKU sumber atau tujuan tidak cocok dengan stok live.');
      const stockReadAt = new Date().toISOString();
      const recommendation = {
        ...option,
        fromMinimum: Number(source.stockAman || source.min || 0),
        toMinimum: Number(target.stockAman || target.min || 0),
        stockReadAt,
        stockSnapshot: {
          readAt: stockReadAt,
          source: { entity: option.fromEntity, kode: option.fromKode, balance: Number(source.stockAkhir ?? source.stok), minimum: Number(source.stockAman || source.min || 0) },
          target: { entity: option.toEntity, kode: option.toKode, balance: Number(target.stockAkhir ?? target.stok), minimum: Number(target.stockAman || target.min || 0) },
          heldTransaction: { clientItemId: row.clientItemId, entity: row.entity, kode: row.kode, quantity: Number(row.qty) },
        },
      };
      const key = `MUTASI-HOLD-${String(row.clientItemId).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 120)}`;
      const result = await stageAgentMutationDraft({ accessToken: session.access_token, userId: session.user.id, recommendation, idempotencyKey: key });
      await recordMutationHistory({
        accessToken: session.access_token,
        idempotencyKey: key,
        source: 'HOLD',
        fromEntity: option.fromEntity,
        toEntity: option.toEntity,
        fromCode: option.fromKode,
        toCode: option.toKode,
        itemName: row.nama || row.kode,
        qty: option.suggestedQty,
        unit: option.satuan || 'Pack',
        status: 'DRAFT',
        reason: `Stok ${row.entity} kurang saat transaksi HOLD`,
        clientItemId: row.clientItemId,
        stockSnapshot: recommendation.stockSnapshot,
      }).catch(() => {});
      setResult({ synced: 0, failed: 0, message: result.created ? 'Draft mutasi berhasil disimpan ke Supabase dan menunggu persetujuan operator.' : 'Draft mutasi dengan identitas yang sama sudah tersimpan. Tidak dibuat duplikat.' });
    } catch (err) {
      setError(err?.message || 'Draft mutasi gagal disimpan. Antrean transaksi asal tetap dipertahankan.');
    } finally {
      setSyncing(false);
    }
  }, [syncing]);

  const handleStageManualHold = useCallback(async (row) => {
    const id = String(row?.clientItemId || '');
    const qty = Number(row?.qty);
    const type = String(row?.type || '').toLowerCase();
    const status = String(row?.queueStatus || '').toUpperCase();
    if (!id || !['keluar', 'barangkeluar'].includes(type.replace(/\s+/g, ''))
        || status !== 'NEEDS_ATTENTION' || row?.preflightBlocked !== true
        || !Number.isFinite(qty) || qty <= 0 || row?.pairedMutationId
        || syncing || bulkRunningRef.current) return;
    setSyncing(true);
    setError(null);
    setResult(null);
    try {
      const freshStock = await fetchStock('ALL', { allowDemo: false });
      const stockRows = Array.isArray(freshStock) ? freshStock : (freshStock?.items || freshStock?.data || []);
      if (!Array.isArray(stockRows) || freshStock?.demo === true || stockRows.length === 0) {
        throw new Error('Stok live tidak tersedia. Item tetap aman di antrean.');
      }
      const stockRow = stockRows.find((item) =>
        String(item.entity || item.entitas || '').trim().toUpperCase() === String(row.entity || '').trim().toUpperCase()
        && String(item.kode || item.kodeBarang || '').trim().toUpperCase() === String(row.kode || '').trim().toUpperCase()
      );
      const rawStock = stockRow?.stockAkhir ?? stockRow?.stok ?? stockRow?.sisa;
      if (!stockRow || rawStock == null || rawStock === '' || !Number.isFinite(Number(rawStock))) {
        throw new Error('Stok live untuk SKU dan entitas ini belum terverifikasi. Item tetap di antrean.');
      }
      if (Math.max(0, Number(rawStock)) >= qty) {
        throw new Error('Stok kini sudah mencukupi. Item tidak dipindahkan ke HOLD; lakukan rekonsiliasi dan input ulang melalui Input.');
      }
      const staged = await callBackendAction('stageHoldFromPreflight', {
        kode: row.kode, entitas: row.entity, qty, tanggal: row.tanggal,
        clientItemId: id, keterangan: 'Pemulihan manual stock-race dari antrean Sinkronisasi',
      });
      if (staged?.success !== true || staged?.status !== 'OPEN'
          || staged?.readBack?.matched !== true || staged?.mainSheetWrite !== false) {
        throw new Error(staged?.error || staged?.code || 'HOLD belum terkonfirmasi. Item tetap aman di antrean.');
      }
      await removePendingByClientIds([id]);
      setRows((prev) => prev.filter((item) => item.clientItemId !== id));
      setResult({
        synced: 0, failed: 0,
        message: 'HOLD terverifikasi untuk seluruh qty ' + qty + '. Tidak ada penulisan ke sheet transaksi utama.',
      });
    } catch (err) {
      setError(err?.message || 'HOLD manual gagal. Item tetap dipertahankan di antrean.');
    } finally {
      setSyncing(false);
    }
  }, [syncing]);

  const handleManualResolve = useCallback(async (row) => {
    if (!row?.clientItemId || syncing || bulkRunningRef.current) return;
    const sheet = ({ masuk: 'Barang masuk', barangMasuk: 'Barang masuk', keluar: 'Barang keluar', barangKeluar: 'Barang keluar', rusak: 'Barang Rusak', barangRusak: 'Barang Rusak' })[row.type] || 'sheet transaksi';
    const confirmed = window.confirm(
      'KONFIRMASI PENYELESAIAN MANUAL\n\n' +
      'Pastikan Anda sudah melihat baris transaksi yang benar di spreadsheet UTAMA.\n' +
      'Sheet: ' + sheet + '\nEntitas: ' + (row.entity || '-') + '\nTanggal: ' + (row.tanggal || '-') +
      '\nKode: ' + (row.kode || '-') + '\nQty: ' + row.qty +
      '\n\nTindakan ini TIDAK mengirim data ke server. Item lokal akan dipindahkan ke Riwayat sebagai selesai manual dan dihapus dari antrean perangkat.\n\nLanjutkan hanya jika data sudah benar-benar tercatat.'
    );
    if (!confirmed) return;
    setSyncing(true); setError(null); setResult(null);
    try {
      const reconciledAt = new Date().toISOString();
      saveToHistory({
        type: row.type, entity: row.entity, kode: row.kode, nama: row.nama,
        qty: row.qty, keterangan: row.keterangan || '', tanggal: row.tanggal,
        source: 'manual-spreadsheet-reconciled',
        reconciliationMethod: 'user-confirmed-main-spreadsheet',
        reconciliationNote: 'Operator mengonfirmasi pencatatan manual pada spreadsheet utama.',
        reconciledAt, clientItemId: row.clientItemId,
        transactionId: 'MANUAL-RECON-' + row.clientItemId,
        status: 'success',
        items: [{ kode: row.kode, nama: row.nama, qty: row.qty }],
      });
      await removePendingByClientIds([row.clientItemId]);
      setRows((prev) => prev.filter((item) => item.clientItemId !== row.clientItemId));
      setResult({ synced: 1, failed: 0, message: 'Selesai manual: item dipindahkan ke Riwayat dengan penanda rekonsiliasi manual. Tidak ada pengiriman ulang.' });
    } catch (err) {
      setError(err?.message || 'Rekonsiliasi manual gagal. Item tetap dipertahankan di antrean.');
      refresh();
    } finally {
      setSyncing(false);
    }
  }, [syncing, refresh]);

  const handleRetryItem = useCallback(async (row) => {
    if (!row?.clientItemId || row.pairedMutationId || bulkRunningRef.current || syncing) return;
    if (String(row.queueStatus || '').toUpperCase() === 'NEEDS_ATTENTION' || row.preflightBlocked || row.holdStagePending) {
      setError('Item ini memerlukan pemeriksaan stok atau data. Gunakan Periksa Stok; jangan kirim ulang langsung.');
      return;
    }
    setError(null);
    setResult(null);
    setSyncing(true);
    try {
      const verification = await verifyPendingItem(row);
      if (verification.success === true && verification.readBack?.matched === true) {
        const finalized = await resolvePendingItem(row);
        if (!finalized.success) throw new Error(finalized.error || 'Read-back cocok, tetapi penyelesaian antrean belum lengkap.');
        setRows(flattenQueue(getPendingQueue()));
        setResult({ synced: 1, failed: 0, message: 'Transaksi sudah tertulis dan terverifikasi. Tidak ada pengiriman ulang.' });
        return;
      }
      const id = String(row.clientItemId);
      const confirmedNotWritten = String(verification.status || '').toUpperCase() === 'NOT_WRITTEN'
        && verification.confirmedNotWritten === true
        && verification.readBack?.matched === false
        && String(verification.transactionId || '') === `TX-${id}`
        && String(verification.nonce || '') === `NC-${id}`;
      if (!confirmedNotWritten) throw new Error(verification.error || 'Status belum pasti. Item tetap di antrean dan tidak dikirim ulang.');
      await updatePendingItemStates([id], 'PENDING_REVIEW', { lastError: '' });
      const result = await syncPendingQueue({ clientItemIds: [id] });
      setRows(flattenQueue(getPendingQueue()));
      setResult({
        synced: Number(result.synced || 0),
        failed: Number(result.failed || 0),
        skipped: !!result.skipped,
        message: result.skipped
          ? 'Pengiriman ulang ditunda. Item tetap aman di antrean.'
          : Number(result.synced || 0) > 0
            ? 'Item berhasil dikirim ulang dan terverifikasi melalui BulkTransaction.'
            : 'Item belum terkonfirmasi. Antrean dipertahankan untuk pemeriksaan berikutnya.',
      });
    } catch (err) {
      setError(err?.message || 'Verifikasi ulang gagal. Item tetap dipertahankan di antrean.');
      setRows(flattenQueue(getPendingQueue()));
    } finally { setSyncing(false); }
  }, [syncing]);

  const handleResolveAttention = useCallback(async (row) => {
    if (!row?.clientItemId || row.pairedMutationId || bulkRunningRef.current || syncing) return;
    const type = String(row.type || '').toLowerCase();
    if (!['keluar', 'barangkeluar'].includes(type)) {
      setError('Periksa Stok hanya tersedia untuk transaksi Barang Keluar.');
      return;
    }
    const id = String(row.clientItemId);
    const qty = Number(row.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError('Qty tidak valid. Item tetap di antrean dan tidak dikirim.');
      return;
    }
    setSyncing(true);
    setError(null);
    setResult(null);
    try {
      const stockRows = await fetchStock(row.entity);
      if (!Array.isArray(stockRows) || stockRows.demo === true) throw new Error('Stok live belum dapat diverifikasi. Item tetap di antrean.');
      const stockRow = stockRows.find((item) =>
        String(item.kode || item.kodeBarang || '').trim().toUpperCase() === String(row.kode || '').trim().toUpperCase()
      );
      const rawAvailable = stockRow?.stockAkhir ?? stockRow?.stok ?? stockRow?.sisa;
      if (rawAvailable == null || rawAvailable === '' || !Number.isFinite(Number(rawAvailable))) {
        throw new Error('Sisa stok live tidak tersedia untuk item ini. Item tetap di antrean.');
      }
      const available = Math.max(0, Number(rawAvailable));
      if (qty > available) {
        const staged = await callBackendAction('stageHoldFromPreflight', {
          kode: row.kode,
          entitas: row.entity,
          qty,
          tanggal: row.tanggal,
          clientItemId: id,
          keterangan: '',
        });
        if (staged?.success !== true || staged?.status !== 'OPEN' ||
            staged?.readBack?.matched !== true || staged?.mainSheetWrite !== false) {
          throw new Error(staged?.error || staged?.code || 'HOLD belum terkonfirmasi. Item tetap di antrean.');
        }
        await removePendingByClientIds([id]);
        setRows(flattenQueue(getPendingQueue()));
        window.dispatchEvent(new CustomEvent('gudangai-hold-changed', { detail: { clientItemId: id, holdId: staged.holdId || staged.transactionId } }));
        setResult({ synced: 0, failed: 0, message: `Seluruh qty ${qty} ${row.satuan || ''} dipindahkan ke HOLD setelah stok live diverifikasi. Tidak ada transaksi utama yang ditulis.` });
        return;
      }
      await updatePendingItemStates([id], 'PENDING_REVIEW', { preflightBlocked: false, holdStagePending: false, lastError: '' });
      const result = await syncPendingQueue({ clientItemIds: [id] });
      setRows(flattenQueue(getPendingQueue()));
      setResult({
        synced: Number(result.synced || 0),
        failed: Number(result.failed || 0),
        skipped: !!result.skipped,
        message: result.skipped
          ? 'Stok cukup, tetapi pengiriman tertunda. Item tetap aman di antrean.'
          : Number(result.synced || 0) > 0
            ? 'Stok live cukup. Transaksi bersih berhasil dikirim dan diverifikasi.'
            : 'Stok live cukup, tetapi transaksi belum terkonfirmasi. Item tetap di antrean.',
      });
    } catch (error) {
      setError(error?.message || 'Pemeriksaan stok gagal. Item tetap di antrean.');
      setRows(flattenQueue(getPendingQueue()));
    } finally {
      setSyncing(false);
    }
  }, [syncing]);

  const handleMarkSuccess = useCallback(async (row) => {
    if (!row?.clientItemId || row.pairedMutationId || bulkRunningRef.current) return;
    setError(null);
    setResult(null);
    setSyncing(true);
    const verification = await resolvePendingItem(row);
    if (!verification.success) {
      setSyncing(false);
      setError(verification.error || 'Server belum mengonfirmasi transaksi. Item tetap di antrean.');
      setResult({ synced: 0, failed: 1, message: 'Belum terkonfirmasi — item tetap di antrean.' });
      return;
    }
    setRows(flattenQueue(getPendingQueue()));
    setSyncing(false);
    setResult({ synced: 1, failed: 0, message: 'Item terverifikasi dan dicatat di Riwayat.' });
  }, []);

  /**
   * Verifikasi server untuk seluruh item yang masih di antrean.
   * Menggunakan read-back (resolvePendingItem). Item yang sudah ditulis di spreadsheet
   * akan dihapus dari antrean dan masuk Riwayat. Tidak mengirim ulang data.
   */
  const handleBulkVerify = useCallback(async () => {
    if (bulkRunningRef.current || syncing) return;
    const candidates = flattenQueue(getPendingQueue()).filter((r) => r.clientItemId && !r.pairedMutationId);
    if (candidates.length === 0) {
      setResult({ synced: 0, failed: 0, message: 'Tidak ada item yang dapat diverifikasi.' });
      return;
    }
    bulkRunningRef.current = true;
    setSyncing(true);
    setError(null);
    setResult(null);
    setBulkVerifyProgress({ done: 0, total: candidates.length, success: 0, failed: 0 });

    let successCount = 0;
    let failedCount = 0;
    let completedCount = 0;
    const failedMessages = [];

    try {
      await mapWithConcurrency(candidates, VERIFY_CONCURRENCY, async (row) => {
        try {
          const verification = await resolvePendingItem(row);
          if (verification.success) {
            successCount += 1;
          } else {
            failedCount += 1;
            if (verification.error && failedMessages.length < 3) {
              failedMessages.push(`${row.nama || row.kode}: ${verification.error}`);
            }
          }
          return verification;
        } catch (verificationError) {
          failedCount += 1;
          if (failedMessages.length < 3) {
            failedMessages.push(`${row.nama || row.kode}: ${verificationError?.message || 'Verifikasi gagal.'}`);
          }
          return { success: false, error: verificationError?.message || 'Verifikasi gagal.' };
        } finally {
          completedCount += 1;
          setBulkVerifyProgress({
            done: completedCount,
            total: candidates.length,
            success: successCount,
            failed: failedCount,
          });
        }
      });
    } finally {
      setRows(flattenQueue(getPendingQueue()));
      setSyncing(false);
      setBulkVerifyProgress(null);
      bulkRunningRef.current = false;
      const remaining = flattenQueue(getPendingQueue()).length;
      setResult({
        synced: successCount,
        failed: failedCount,
        message:
          successCount > 0
            ? `${successCount} item terverifikasi server & dicatat di Riwayat` +
              (failedCount > 0 ? ` · ${failedCount} belum terkonfirmasi` : '') +
              (remaining > 0 ? ` · ${remaining} masih di antrean` : '') +
              (failedMessages.length ? `. Contoh: ${failedMessages[0]}` : '')
            : failedCount > 0
              ? `Belum ada item yang terkonfirmasi server (${failedCount} diperiksa). Item tetap di antrean. ${failedMessages[0] || ''}`
              : 'Tidak ada perubahan.',
      });
      if (failedCount > 0 && successCount === 0) {
        setError(failedMessages[0] || 'Server belum mengonfirmasi transaksi melalui read-back.');
      }
    }
  }, [syncing]);

  /** Refresh antrean + otomatis coba verifikasi massal jika ada item. */
  const handleRefreshAndVerify = useCallback(async () => {
    if (bulkRunningRef.current || syncing) return;
    refresh();
    await new Promise((r) => setTimeout(r, 80));
    const current = flattenQueue(getPendingQueue());
    if (current.some((r) => r.clientItemId)) {
      await handleBulkVerify();
    } else {
      setResult({ synced: 0, failed: 0, message: 'Antrean sudah kosong.' });
    }
  }, [refresh, handleBulkVerify, syncing]);

  const handleSendAll = useCallback(async () => {
    if (total === 0 || syncing || circuit.open || bulkRunningRef.current) return;
    setSyncing(true);
    setResult(null);
    setError(null);
    setProgress(null);
    const before = flattenQueue(getPendingQueue());
    try {
      const ids = before.map((row) => String(row.clientItemId || '')).filter(Boolean);
      const res = await syncPendingQueue({ clientItemIds: ids });
      if (res?.skipped) await releasePendingAutoSend(ids);
      else await completePendingAutoSend(ids);
      const after = flattenQueue(getPendingQueue());
      const afterIds = new Set(after.map((row) => row.clientItemId).filter(Boolean));
      const confirmedCount = before.filter((row) => row.clientItemId && !afterIds.has(row.clientItemId)).length;
      setRows(after);
      setResult({
        synced: res.synced ?? confirmedCount,
        failed: res.failed ?? 0,
        skipped: !!res.skipped,
        message: res.skipped
          ? 'Sinkronisasi tertunda. Item tetap aman di antrean.'
          : `${res.synced ?? confirmedCount} item terkonfirmasi · ${after.length} item masih memerlukan verifikasi.`,
      });
    } catch (err) {
      setError(err?.message || 'Gagal menjalankan sinkronisasi.');
      refresh();
    } finally {
      setSyncing(false);
      setProgress(null);
    }
  }, [total, syncing, circuit.open, refresh]);

  const isBusy = syncing || bulkRunningRef.current;

  return (
    <div className="sq-page pb-4 animate-fade-in space-y-3.5">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack}
          className="sq-action sq-action--secondary w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-600 shadow-sm"
          aria-label="Kembali">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <button
              type="button"
              onClick={handleRefreshAndVerify}
              disabled={isBusy}
              title="Muat ulang antrean dan verifikasi server untuk semua item"
              className="sq-action sq-action--manual page-title-icon w-9 h-9 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-700 flex items-center justify-center disabled:opacity-50 active:scale-95 transition"
              aria-label="Refresh dan verifikasi semua"
            >
              <RefreshCw className={`h-4 w-4 ${isBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
            Sinkronisasi
          </h1>
          <p className="text-[11px] text-slate-500">
            {total === 0 ? 'Tidak ada item tertunda' : `${total} item dalam antrean`}
            {pendingVerifyCount > 0 ? ` · ${pendingVerifyCount} perlu verifikasi` : ''}
          </p>
        </div>
      </div>

      <section aria-label="Fungsi HOLD dan Mutasi" className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => onNavigate?.('hold')}
          className="sq-tool-card group min-h-[112px] rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-3 text-left shadow-sm transition active:scale-[0.98] hover:border-amber-300"
          aria-label="Buka halaman HOLD">
          <span className="mb-2 flex size-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><ClipboardList className="size-5" /></span>
          <span className="block text-sm font-extrabold text-slate-900">HOLD</span>
          <span className="mt-1 block text-[10px] leading-snug text-slate-600">Item stok kurang dan penyelesaiannya</span>
        </button>
        <button type="button" onClick={() => onNavigate?.('mutasi')}
          className="sq-tool-card group min-h-[112px] rounded-2xl border border-cyan-200 bg-gradient-to-br from-cyan-50 to-white p-3 text-left shadow-sm transition active:scale-[0.98] hover:border-cyan-300"
          aria-label="Buka halaman Mutasi">
          <span className="mb-2 flex size-10 items-center justify-center rounded-xl bg-cyan-100 text-cyan-700"><ArrowLeftRight className="size-5" /></span>
          <span className="block text-sm font-extrabold text-slate-900">MUTASI</span>
          <span className="mt-1 block text-[10px] leading-snug text-slate-600">Transfer stok antar entitas CV ↔ PT</span>
        </button>
      </section>

      {/* Tombol aksi massal verifikasi — selalu tampil jika ada item */}
      {total > 0 && (
        <div className="sq-surface sq-verify-panel rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3 py-3 space-y-2">
          <p className="sq-verify-copy text-[11px] text-emerald-900 leading-snug">
            Jika notifikasi sukses sudah muncul dan data sudah tertulis di Spreadsheet utama, gunakan <b>Verifikasi semua</b>. Tidak mengirim ulang — hanya memindahkan item yang sudah terkonfirmasi server ke Riwayat.
          </p>
          <button
            type="button"
            onClick={handleBulkVerify}
            disabled={isBusy || verifyCandidates.length === 0}
            className="sq-action sq-action--verify-primary w-full py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md disabled:opacity-50 active:scale-[0.99] transition"
          >
            {bulkVerifyProgress ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Memverifikasi {bulkVerifyProgress.done}/{bulkVerifyProgress.total}
                {' · '}
                OK {bulkVerifyProgress.success}
                {bulkVerifyProgress.failed > 0 ? ` · Gagal ${bulkVerifyProgress.failed}` : ''}
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                Verifikasi semua di server ({verifyCandidates.length})
              </>
            )}
          </button>
        </div>
      )}

      {syncing && progress && (
        <div className="sq-surface sq-status--info rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-2.5 text-xs text-cyan-900 space-y-2" role="status">
          <div className="grid grid-cols-4 gap-1.5 text-center">
            <div className="rounded-lg bg-white/80 py-1.5 border border-cyan-100">
              <p className="text-[10px] font-semibold text-slate-500">Proses</p>
              <p className="text-sm font-black text-slate-900 tabular-nums">{progress.totalProses ?? progress.total ?? 0}</p>
            </div>
            <div className="rounded-lg bg-emerald-50 py-1.5 border border-emerald-200">
              <p className="text-[10px] font-semibold text-emerald-700">Done</p>
              <p className="text-sm font-black text-emerald-800 tabular-nums">{progress.done ?? progress.success ?? 0}</p>
            </div>
            <div className="rounded-lg bg-amber-50 py-1.5 border border-amber-200">
              <p className="text-[10px] font-semibold text-amber-700">Hold</p>
              <p className="text-sm font-black text-amber-800 tabular-nums">{progress.hold ?? 0}</p>
            </div>
            <div className="rounded-lg bg-cyan-100/70 py-1.5 border border-cyan-200">
              <p className="text-[10px] font-semibold text-cyan-800">Sisa</p>
              <p className="text-sm font-black text-cyan-900 tabular-nums">{progress.sisa ?? Math.max(0, (progress.total || 0) - (progress.sent || 0))}</p>
            </div>
          </div>
          <p className="font-semibold text-[11px]">{progress.activeEntity ? `[${progress.activeEntity}] ` : ''}Chunk {progress.sent || 0}/{progress.total || 0}{progress.failed > 0 ? ` · perlu verifikasi ${progress.failed}` : ''}</p>
          <progress className="h-1.5 w-full accent-cyan-700" aria-label="Progres sinkronisasi" max={Math.max(1, progress.total || 1)} value={Math.min(progress.total || 0, (progress.done ?? progress.success ?? 0) + (progress.hold ?? 0))} />
        </div>
      )}

      {circuit.open && (
        <div className="sq-surface sq-status--warning rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-900">
          <p className="font-bold">Sinkronisasi dijeda sementara</p>
          <p className="mt-0.5 text-amber-800/90">Pengaman write aktif selama {Math.ceil(circuit.retryAfterMs / 1000)} detik. Jangan kirim ulang item yang sudah di sheet.</p>
        </div>
      )}

      {total === 0 ? (
        <div className="py-6 text-center space-y-2">
          <CheckCircle2 className="sq-empty-icon w-10 h-10 text-emerald-500 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">Tidak ada item tertunda</p>
          <p className="text-xs text-slate-500">Tidak ada transaksi yang menunggu sinkronisasi di perangkat ini.</p>
          <div className="mt-3 flex flex-col sm:flex-row items-center justify-center gap-2">
            <button type="button" onClick={() => onNavigate?.('riwayat')}
              className="sq-action sq-action--primary w-full sm:w-auto px-4 py-2.5 rounded-xl bg-cyan-700 text-white text-sm font-semibold"
              aria-label="Buka Riwayat">
              Buka Riwayat
            </button>
            <button type="button" onClick={onBack}
              className="sq-action sq-action--secondary w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold">
              Kembali
            </button>
          </div>
          {result && (
            <div className={`sq-result mt-3 rounded-xl border px-3 py-2.5 text-left text-xs ${result.failed > 0 || result.skipped ? 'sq-status--warning border-amber-200 bg-amber-50 text-amber-900' : 'sq-status--success border-emerald-200 bg-emerald-50 text-emerald-900'}`} role="status" aria-live="polite">
              <p className="font-semibold">{result.message}</p>
              {(result.holdMutasiCount > 0 || result.holdIndependenCount > 0 || result.holdCount > 0) && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {result.holdMutasiCount > 0 && (
                    <button type="button" onClick={() => onNavigate?.('mutasi')} className="sq-action rounded-lg border border-amber-300 bg-white px-3 py-2 font-bold text-amber-900">
                      Lihat {result.holdMutasiCount} HOLD Mutasi
                    </button>
                  )}
                  {result.holdIndependenCount > 0 && (
                    <button type="button" onClick={() => onNavigate?.('hold')} className="sq-action rounded-lg border border-amber-300 bg-white px-3 py-2 font-bold text-amber-900">
                      Lihat {result.holdIndependenCount} HOLD Independen
                    </button>
                  )}
                  {result.holdCount > (result.holdMutasiCount + result.holdIndependenCount) && (
                    <button type="button" onClick={() => onNavigate?.('hold')} className="sq-action rounded-lg border border-amber-300 bg-white px-3 py-2 font-bold text-amber-900">
                      Lihat HOLD
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          {error && (
            <div className="sq-result sq-status--danger mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-left text-xs text-red-900" role="alert">
              <p>{error}</p>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {visibleRows.map((row) => (
              <QueueItem
                key={row.key}
                row={row}
                onVerify={handleMarkSuccess}
                onRetry={handleRetryItem}
                onResolveAttention={handleResolveAttention}
                onRemove={handleRemove}
                onManualResolve={handleManualResolve}
                onStageManualHold={handleStageManualHold}
                syncing={isBusy}
                    mutationOption={buildHoldMutationOption(row, stockItems)}
                    stockSnapshot={stockItems.find((item) => String(item.entity || item.entitas || '').trim().toUpperCase() === String(row.entity || '').trim().toUpperCase() && String(item.kode || item.kodeBarang || '').trim().toUpperCase() === String(row.kode || '').trim().toUpperCase())}
                    onStageMutation={handleStageHoldMutation}
              />
            ))}
            {rows.length > limit && (
              <button type="button" onClick={loadMore} className="sq-action sq-action--secondary w-full py-2.5 rounded-xl border border-cyan-200 bg-cyan-50 text-cyan-800 text-xs font-bold">
                Tampilkan lebih banyak ({rows.length - limit} tersisa)
              </button>
            )}
          </div>

          <div className="sticky bottom-0 pt-2 pb-1 space-y-2">
            <button
              type="button"
              onClick={handleBulkVerify}
              disabled={isBusy || verifyCandidates.length === 0}
              className="sq-action sq-action--verify-primary w-full py-3 rounded-2xl bg-emerald-600 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              {bulkVerifyProgress
                ? `Verifikasi ${bulkVerifyProgress.done}/${bulkVerifyProgress.total}…`
                : `Verifikasi semua di server (${verifyCandidates.length})`}
            </button>
            <button type="button" onClick={handleSendAll}
              disabled={isBusy || total === 0 || circuit.open}
              className="sq-action sq-action--primary w-full py-3.5 rounded-2xl bg-gradient-to-r from-cyan-600 to-teal-600 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-lg disabled:opacity-50">
              {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {circuit.open ? 'Dijeda Sementara' : syncing ? 'Mengirim transaksi bersih…' : 'Kirim transaksi bersih (' + total + ')'}
            </button>
          </div>

          {result && (
            <div className={`sq-result rounded-2xl border px-3 py-2.5 text-xs ${result.failed > 0 || result.skipped ? 'sq-status--warning border-amber-200 bg-amber-50 text-amber-900' : 'sq-status--success border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
              <p className="font-semibold">{result.message}</p>
              {(result.holdMutasiCount > 0 || result.holdIndependenCount > 0 || result.holdCount > 0) && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {result.holdMutasiCount > 0 && (
                    <button type="button" onClick={() => onNavigate?.('mutasi')} className="sq-action rounded-lg border border-amber-300 bg-white px-3 py-2 font-bold text-amber-900">
                      Lihat {result.holdMutasiCount} HOLD Mutasi
                    </button>
                  )}
                  {result.holdIndependenCount > 0 && (
                    <button type="button" onClick={() => onNavigate?.('hold')} className="sq-action rounded-lg border border-amber-300 bg-white px-3 py-2 font-bold text-amber-900">
                      Lihat {result.holdIndependenCount} HOLD Independen
                    </button>
                  )}
                  {result.holdCount > 0 && result.holdMutasiCount === 0 && result.holdIndependenCount === 0 && (
                    <button type="button" onClick={() => onNavigate?.('hold')} className="sq-action rounded-lg border border-amber-300 bg-white px-3 py-2 font-bold text-amber-900">
                      Lihat HOLD
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="sq-result sq-status--danger rounded-2xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-900 flex gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <p>{error}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}