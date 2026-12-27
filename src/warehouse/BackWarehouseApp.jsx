import React, { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import {
  Activity, AlertCircle, ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Bell, Boxes,
  CheckCircle2, ChevronDown, Clock3, Database, LayoutDashboard, Package,
  PackagePlus, Plus, RefreshCw, Search, ShieldCheck, Snowflake, Trash2, Wifi, WifiOff, X,
} from 'lucide-react';
import { createBackApi } from '../data/backApi.js';
import { buildMutationRecommendations } from '../../shared/mutationRecommendations.js';
import { entityOf, normalizeBackStockItem, normalizeHistoryEntry, normalizeItemCode } from '../data/warehouseNormalizer.js';
import './back-warehouse.css';
import RubeeMiniFab from '../components/RubeeMiniFab';

const AIAssistantPage = lazy(() => import('../pages/AIAssistantPage'));

const SESSION_KEY = 'gudangai_supabase_session_v1';
const BACK_DRAFT_KEY = 'gudangai_back_transaction_draft_v1';
const ENTITIES = [
  { id: 'CV', label: 'CV' },
  { id: 'PT', label: 'PT' },
  { id: 'BAHAN_BAKU', label: 'Bahan Baku' },
];
const TX_TYPES = [
  { id: 'MASUK', label: 'Masuk', detail: 'Penerimaan barang', icon: PackagePlus },
  { id: 'KELUAR', label: 'Keluar', detail: 'Pengeluaran barang', icon: ArrowUpFromLine },
  { id: 'RUSAK', label: 'Rusak', detail: 'Barang rusak', icon: AlertCircle },
];

const safeMessage = (value) => {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.message;
  if (value && typeof value === 'object') return String(value.message || value.error?.message || value.code || 'Terjadi kesalahan pada Gudang Belakang.');
  return value == null ? 'Terjadi kesalahan pada Gudang Belakang.' : String(value);
};
const unwrap = (payload) => {
  const candidates = [payload?.data?.items, payload?.items, payload?.data?.stock, payload?.data?.rows, payload?.data];
  return candidates.find(Array.isArray) || [];
};
const fmt = (value) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(value) || 0);
const dateLabel = (value) => {
  if (!value) return 'Belum tersedia';
  const raw = String(value).trim();
  if (/^\\d{4}-\\d{2}-\\d{2}$/.test(raw)) return raw;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? raw : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date) + ' · ' + new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(date) + ' WIB';
};
const backTxLabel = (value) => {
  const s = String(value || '').toLowerCase();
  if (s.includes('masuk') || s.includes('in')) return 'Masuk';
  if (s.includes('keluar') || s.includes('out')) return 'Keluar';
  if (s.includes('rusak') || s.includes('damage')) return 'Rusak';
  return value || 'Transaksi';
};
const backHistoryStatus = (value) => {
  const s = String(value || '').toLowerCase();
  if (s.includes('digantikan') || s.includes('replaced')) return 'DIGANTIKAN';
  if (s.includes('dibatalkan') || s.includes('cancel')) return 'DIBATALKAN';
  if (s.includes('gagal') || s.includes('fail') || s.includes('error')) return 'GAGAL';
  if (s.includes('perlu') || s.includes('review')) return 'PERLU CEK';
  return 'OK';
};
const isReplacedHistory = (item) => backHistoryStatus(item?.status || item?.state || item?.syncStatus) === 'DIGANTIKAN';
const todayISO = () => {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
};
const newClientTxId = () => {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  } catch { /* fallback below */ }
  return 'BACK-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
};
const normalizeEntity = (value) => String(value || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
const isValidISODate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const date = new Date(String(value) + 'T00:00:00.000Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const parseQty = (value) => {
  const parsed = Number(String(value ?? '').trim().replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : 0;
};
const readDraft = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(BACK_DRAFT_KEY) || 'null');
    if (!raw || raw.version !== 1) return null;
    const cart = Array.isArray(raw.cart) ? raw.cart.slice(0, 35).map((item) => ({
      kode: normalizeItemCode(item?.kode),
      nama: String(item?.nama || ''),
      satuan: String(item?.satuan || ''),
      qty: item?.qty ?? 1,
      keterangan: String(item?.keterangan || ''),
      clientItemId: String(item?.clientItemId || newClientTxId()),
    })).filter((item) => item.kode) : [];
    return {
      type: TX_TYPES.some((type) => type.id === raw.type) ? raw.type : 'KELUAR',
      entity: ENTITIES.some((entity) => entity.id === raw.entity) ? raw.entity : 'CV',
      tanggal: isValidISODate(raw.tanggal) ? raw.tanggal : todayISO(),
      clientTxId: String(raw.clientTxId || newClientTxId()),
      cart,
    };
  } catch { return null; }
};

function getApi() {
  return createBackApi({ getAuthToken: async () => {
    try { return String(JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')?.access_token || ''); }
    catch { return ''; }
  } });
}

const MUTATION_UI_ENABLED = false;

export default function BackWarehouseApp({ onBack }) {
  const [agentOpen, setAgentOpen] = useState(false);
  const [tab, setTab] = useState('home');
  const [recommendationOpen, setRecommendationOpen] = useState(false);
  const [mutationRecommendations, setMutationRecommendations] = useState([]);
  const [recommendationError, setRecommendationError] = useState('');
  const [stockEntity, setStockEntity] = useState('ALL');
  const [stockQuery, setStockQuery] = useState('');
  const [transactionQuery, setTransactionQuery] = useState('');
  const [stock, setStock] = useState([]);
  const [history, setHistory] = useState([]);
  const [metadata, setMetadata] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [lastRead, setLastRead] = useState('');
  const [busy, setBusy] = useState(false);

  const [initialDraft] = useState(readDraft);
  const [transactionType, setTransactionType] = useState(initialDraft?.type || 'KELUAR');
  const [transactionEntity, setTransactionEntity] = useState(initialDraft?.entity || 'CV');
  const [transactionDate, setTransactionDate] = useState(initialDraft?.tanggal || todayISO());
  const [cart, setCart] = useState(initialDraft?.cart || []);
  const [clientTxId, setClientTxId] = useState(initialDraft?.clientTxId || newClientTxId());
  const [reviewOpen, setReviewOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [transactionError, setTransactionError] = useState('');
  const [transactionSuccess, setTransactionSuccess] = useState('');
  const submittingRef = useRef(false);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const api = getApi();
      const [health, meta, stocks, dash, logs] = await Promise.allSettled([
        api.health(),
        api.getSourceMetadata(),
        api.getAllStock(),
        api.getDashboardData(),
        api.getTransactionHistory({ days: 30 }),
      ]);
      if (health.status === 'rejected') throw health.reason;
      if (!(health.value?.ok || health.value?.success)) throw new Error('Health Gudang Belakang belum terverifikasi.');
      if (stocks.status === 'rejected') throw stocks.reason;
      const rawStockItems = unwrap(stocks.value);
      setStock(rawStockItems.map(normalizeBackStockItem).filter(Boolean));
      const stockReadAt = stocks.value?.sourceReadAt || stocks.value?.data?.sourceReadAt;
      const mutationResult = buildMutationRecommendations(rawStockItems, { warehouseId:'BACK', sourceReadAt:stockReadAt });
      setMutationRecommendations(mutationResult.ok ? mutationResult.recommendations : []);
      setRecommendationError(mutationResult.ok ? '' : mutationResult.code || 'STOCK_SNAPSHOT_INVALID');
      setMetadata(meta.status === 'fulfilled' ? meta.value : null);
      setDashboard(dash.status === 'fulfilled' ? dash.value : null);
      setHistory(logs.status === 'fulfilled' ? unwrap(logs.value).map((item) => normalizeHistoryEntry(item, 'BACK')).filter((item) => item && !isReplacedHistory(item)) : []);
      setLastRead(stocks.value?.sourceReadAt || stocks.value?.data?.sourceReadAt || health.value?.data?.serverTime || new Date().toISOString());
      setStatus('online');
      const partial = [];
      if (meta.status === 'rejected') partial.push('metadata');
      if (dash.status === 'rejected') partial.push('dashboard');
      if (logs.status === 'rejected') partial.push('riwayat');
      if (partial.length) setError('Sebagian sumber belum dapat dibaca: ' + partial.join(', ') + '. Data stok tetap berasal dari API Gudang Belakang.');
    } catch (err) {
      setStatus('error');
      setError(safeMessage(err));
      setMutationRecommendations([]);
      setRecommendationError(safeMessage(err));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    try {
      if (!cart.length) {
        localStorage.removeItem(BACK_DRAFT_KEY);
        return;
      }
      localStorage.setItem(BACK_DRAFT_KEY, JSON.stringify({
        version: 1,
        type: transactionType,
        entity: transactionEntity,
        tanggal: transactionDate,
        clientTxId,
        cart,
        savedAt: Date.now(),
      }));
    } catch { /* Draft persistence must never block operator input. */ }
  }, [transactionType, transactionEntity, transactionDate, clientTxId, cart]);

  const summary = useMemo(() => ({
    total: stock.length,
    aman: stock.filter((item) => ['AMAN', 'NORMAL'].includes(item.status)).length,
    waspada: stock.filter((item) => ['DI_BAWAH_AMAN', 'WASPADA'].includes(item.status)).length,
    kritis: stock.filter((item) => ['HABIS', 'KRITIS', 'KOSONG'].includes(item.status)).length,
    cv: stock.filter((item) => normalizeEntity(item.entity) === 'CV').length,
    pt: stock.filter((item) => normalizeEntity(item.entity) === 'PT').length,
    bb: stock.filter((item) => normalizeEntity(item.entity) === 'BAHAN_BAKU').length,
  }), [stock]);

  const filteredStock = useMemo(() => {
    const needle = stockQuery.trim().toLowerCase();
    return stock.filter((item) => (stockEntity === 'ALL' || normalizeEntity(item.entity) === stockEntity)
      && (!needle || [item.kode, item.nama, item.divisi, item.entity].some((value) => String(value || '').toLowerCase().includes(needle))));
  }, [stock, stockEntity, stockQuery]);

  const transactionMatches = useMemo(() => {
    const needle = transactionQuery.trim().toLowerCase();
    return stock.filter((item) => normalizeEntity(item.entity) === transactionEntity
      && entityOf(item.kode) === transactionEntity
      && (!needle || [item.kode, item.nama, item.divisi].some((value) => String(value || '').toLowerCase().includes(needle)))
      && !cart.some((line) => line.kode === item.kode)).slice(0, 12);
  }, [stock, transactionEntity, transactionQuery, cart]);

  const cartErrors = useMemo(() => cart.map((line) => {
    const qty = parseQty(line.qty);
    if (!line.kode || entityOf(line.kode) !== transactionEntity) return 'Kode barang tidak cocok dengan entitas transaksi.';
    if (!(qty > 0) || qty > 1000000) return 'Qty harus lebih dari nol dan maksimal 1.000.000.';
    if (transactionType !== 'MASUK') {
      const current = stock.find((item) => item.kode === line.kode);
      if (!current) return 'Stok terbaru tidak tersedia untuk memverifikasi jumlah keluar/rusak.';
      if (qty > current.akhir) return 'Jumlah ' + (line.nama || line.kode) + ' melebihi stok tersedia (' + fmt(current.akhir) + ' ' + current.satuan + ').';
    }
    return '';
  }), [cart, stock, transactionEntity, transactionType]);

  const cartHasErrors = cartErrors.some(Boolean);
  const title = tab === 'home' ? 'Ringkasan' : tab === 'stock' ? 'Stok Cold Storage' : tab === 'history' ? 'Riwayat Transaksi' : 'Input Transaksi';

  const startTransaction = (type) => {
    if (transactionType !== type) setClientTxId(newClientTxId());
    setTransactionType(type);
    setTransactionError('');
    setTransactionSuccess('');
    setTab('transaction');
  };

  const addToCart = (item) => {
    if (cart.length >= 35) {
      setTransactionError('Satu transaksi dapat memuat maksimal 35 item. Selesaikan transaksi ini sebelum membuat transaksi berikutnya.');
      return;
    }
    if (entityOf(item.kode) !== transactionEntity) {
      setTransactionError('Kode barang tidak cocok dengan entitas transaksi.');
      return;
    }
    setTransactionError('');
    setTransactionSuccess('');
    setClientTxId(newClientTxId());
    setCart((previous) => [...previous, {
      kode: item.kode,
      nama: item.nama || item.kode,
      satuan: item.satuan || '',
      qty: '',
      keterangan: '',
      clientItemId: newClientTxId(),
    }]);
    setTransactionQuery('');
  };

  const updateCartLine = (index, patch) => {
    const payloadChanged = Object.entries(patch).some(([key, value]) => {
      const previous = cart[index]?.[key];
      if (key === 'qty') return parseQty(previous) !== parseQty(value);
      if (key === 'keterangan') return String(previous || '').trim() !== String(value || '').trim();
      return previous !== value;
    });
    if (payloadChanged) setClientTxId(newClientTxId());
    setCart((previous) => previous.map((line, lineIndex) => lineIndex === index ? { ...line, ...patch } : line));
    setTransactionError('');
    setTransactionSuccess('');
  };

  const removeCartLine = (index) => {
    setClientTxId(newClientTxId());
    setCart((previous) => previous.filter((_, lineIndex) => lineIndex !== index));
    setTransactionError('');
  };

  const clearDraft = () => {
    if (submittingRef.current) return;
    setCart([]);
    setClientTxId(newClientTxId());
    setReviewOpen(false);
    setTransactionError('');
    setTransactionSuccess('');
    try { localStorage.removeItem(BACK_DRAFT_KEY); } catch { /* ignore storage restrictions */ }
  };

  const submitTransaction = async () => {
    if (submittingRef.current || !cart.length || cart.length > 35 || cartHasErrors || !isValidISODate(transactionDate) || status !== 'online') return;
    submittingRef.current = true;
    setSubmitting(true);
    setTransactionError('');
    setTransactionSuccess('');
    try {
      const response = await getApi().submitTransaction({
        type: transactionType,
        entity: transactionEntity,
        tanggal: transactionDate,
        clientTxId,
        items: cart.map((line) => ({
          kode: normalizeItemCode(line.kode),
          qty: parseQty(line.qty),
          ...(line.keterangan.trim() ? { keterangan: line.keterangan.trim().slice(0, 240) } : {}),
          clientItemId: line.clientItemId,
        })),
      });
      if (!(response?.success || response?.ok || ['APPLIED', 'SUCCESS', 'COMPLETED'].includes(String(response?.status || '').toUpperCase()))) {
        throw Object.assign(new Error(response?.message || response?.error || 'Server belum mengonfirmasi transaksi.'), { code: response?.code || 'BACK_UNCONFIRMED' });
      }
      setTransactionSuccess('Transaksi berhasil dikirim ke Gudang Belakang.');
      setCart([]);
      setClientTxId(newClientTxId());
      setReviewOpen(false);
      try { localStorage.removeItem(BACK_DRAFT_KEY); } catch { /* ignore storage restrictions */ }
      await load();
    } catch (err) {
      setTransactionError(safeMessage(err));
      setReviewOpen(false);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return <div className="back-app">
    <header className="back-topbar">
      <div className="back-brand"><span className="back-brand-icon"><Snowflake size={22}/></span><div><strong>GUDANG BELAKANG</strong><small>{title} · Cold Storage</small></div></div>
      <div className="back-top-actions"><span className={'back-connection ' + status}>{status === 'online' ? <Wifi size={14}/> : status === 'loading' ? <Activity size={14}/> : <WifiOff size={14}/>} {status === 'online' ? 'Terhubung' : status === 'loading' ? 'Menunggu' : 'Gagal · Coba lagi'}</span>{MUTATION_UI_ENABLED && <button className="back-icon-btn relative" onClick={() => setRecommendationOpen(true)} aria-label="Notifikasi rekomendasi mutasi"><Bell size={17}/>{mutationRecommendations.length > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-rose-600 px-1 text-[10px] font-extrabold leading-4 text-white">{mutationRecommendations.length}</span>}</button>}<button className="back-icon-btn" onClick={() => void load()} disabled={busy || submitting} aria-label="Muat ulang"><RefreshCw size={17} className={busy ? 'back-spin' : ''}/></button></div>
    </header>
    {MUTATION_UI_ENABLED && recommendationOpen && <div className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-slate-950/55 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Rekomendasi mutasi CV dan PT">
      <section className="my-3 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:my-8 sm:p-6">
        <div className="flex items-center justify-between gap-3"><div><h2 className="text-base font-extrabold text-slate-900">Notifikasi Mutasi CV ↔ PT</h2><p className="mt-1 text-xs text-slate-500">Gudang Belakang · berdasarkan stok live</p></div><button type="button" className="back-icon-btn" onClick={() => setRecommendationOpen(false)} aria-label="Tutup notifikasi"><X size={17}/></button></div>
        {recommendationError && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Rekomendasi belum dapat diverifikasi: {recommendationError}</p>}
        {!recommendationError && !mutationRecommendations.length && <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Belum ada pasangan CV ↔ PT yang memenuhi batas minimum dan surplus berdasarkan pembacaan stok terbaru.</p>}
        <div className="mt-4 space-y-3">{mutationRecommendations.map((item) => <article key={item.fromKode + ':' + item.toKode + ':' + item.stockReadAt} className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
          <p className="text-sm font-bold text-slate-900">{item.nama} · {fmt(item.suggestedQty)} {item.satuan}</p>
          <p className="mt-1 text-xs text-slate-700">{item.fromEntity} {fmt(item.fromStock)} (min. {fmt(item.fromMinimum)}) → {item.toEntity} {fmt(item.toStock)} (min. {fmt(item.toMinimum)})</p>
          <p className="mt-1 text-xs text-slate-600">{item.reason}</p>
          <p className="mt-1 text-[10px] text-slate-500">Baca: {dateLabel(item.stockReadAt)} · SKU {item.fromKode} → {item.toKode}</p>
        </article>)}</div>
        <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">Rekomendasi ini hanya informasi. Draft dan eksekusi mutasi dua sisi untuk Gudang Belakang belum diaktifkan; stok tidak berubah dari panel ini.</p>
        <div className="mt-4 flex justify-end"><button type="button" className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white" onClick={() => setRecommendationOpen(false)}>Tutup</button></div>
      </section>
    </div>}
    <main className="back-main">
      <div className="back-welcome"><div><p className="back-kicker">AREA OPERASIONAL · BACK-2.1.0</p><h1>Gudang Belakang</h1><p>Pemantauan stok dan aktivitas cold storage.</p></div><button className="back-switch" onClick={onBack}><ArrowLeftRight size={15}/> Ganti gudang</button></div>
      {error && <div className={'back-alert ' + (status === 'error' ? 'is-error' : 'is-warning')} role="status"><AlertCircle size={17}/><span>{error}</span><button type="button" className="back-text-action" onClick={() => void load()} disabled={busy || submitting}>{busy ? 'Memeriksa…' : 'Coba lagi'}</button></div>}
      <section className="back-source-strip"><span><Database size={14}/> Sumber: Spreadsheet Gudang Belakang</span><span><Clock3 size={14}/> Baca: {dateLabel(lastRead)}</span></section>
      <nav className="back-tabs" aria-label="Navigasi Gudang Belakang">
        <button className={tab === 'home' ? 'active' : ''} aria-current={tab === 'home' ? 'page' : undefined} onClick={() => setTab('home')}><LayoutDashboard size={17}/> Ringkasan</button>
        <button className={tab === 'transaction' ? 'active' : ''} aria-current={tab === 'transaction' ? 'page' : undefined} onClick={() => setTab('transaction')}><ArrowDownToLine size={17}/> Transaksi</button>
        <button className={tab === 'stock' ? 'active' : ''} aria-current={tab === 'stock' ? 'page' : undefined} onClick={() => setTab('stock')}><Package size={17}/> Stok</button>
        <button className={tab === 'history' ? 'active' : ''} aria-current={tab === 'history' ? 'page' : undefined} onClick={() => setTab('history')}><Clock3 size={17}/> Riwayat</button>
      </nav>

      {tab === 'home' && <>
        <section className="back-metric-grid">
          <article className="back-metric back-metric-primary"><span>Total item terbaca</span><strong>{fmt(summary.total)}</strong><small>Data aktual API BACK</small></article>
          <article className="back-metric"><span><i className="dot green"/> Aman</span><strong>{fmt(summary.aman)}</strong><small>Di atas batas minimum</small></article>
          <article className="back-metric"><span><i className="dot amber"/> Waspada</span><strong>{fmt(summary.waspada)}</strong><small>Perlu dipantau</small></article>
          <article className="back-metric"><span><i className="dot red"/> Kritis / habis</span><strong>{fmt(summary.kritis)}</strong><small>Perlu tindak lanjut</small></article>
        </section>
        <section className="back-quick-actions" aria-label="Akses cepat transaksi">
          <div className="back-section-heading"><h2>Akses transaksi</h2><span>Gudang Belakang</span></div>
          <div className="back-quick-grid">
            {TX_TYPES.map(({ id, label, detail, icon: Icon }) => <button type="button" className={'back-quick-action tx-' + id.toLowerCase()} key={id} onClick={() => startTransaction(id)}><span className="back-quick-icon"><Icon size={19}/></span><span><strong>{label}</strong><small>{detail}</small></span><Plus size={17}/></button>)}
          </div>
        </section>
        <section className="back-panel"><div className="back-panel-head"><div><h2>Komposisi entitas</h2><p>Jumlah baris item dari sumber Gudang Belakang</p></div><Boxes size={19}/></div><div className="back-entity-grid"><div><b>{fmt(summary.cv)}</b><span>CV</span></div><div><b>{fmt(summary.pt)}</b><span>PT</span></div><div><b>{fmt(summary.bb)}</b><span>Bahan Baku</span></div></div></section>
        <section className="back-panel"><div className="back-panel-head"><div><h2>Status sumber data</h2><p>Hasil pembacaan layanan BACK</p></div><ShieldCheck size={19}/></div><div className="back-source-list"><div><span>Health endpoint</span><b className={status === 'online' ? 'ok' : 'bad'}>{status === 'online' ? 'Terhubung' : status === 'loading' ? 'Memeriksa' : 'Gagal'}</b></div><div><span>Metadata spreadsheet</span><b>{metadata ? 'Terbaca' : 'Belum tersedia'}</b></div><div><span>Dashboard Live</span><b>{dashboard ? 'Terbaca' : 'Belum tersedia'}</b></div><div><span>Riwayat transaksi</span><b>{history.length ? fmt(history.length) + ' baris' : 'Belum ada / belum tersedia'}</b></div></div></section>
        {history.length > 0 && <section className="back-panel"><div className="back-panel-head"><div><h2>Aktivitas terbaru</h2><p>Riwayat yang dikembalikan API BACK</p></div><button className="back-text-action" onClick={() => setTab('history')}>Lihat semua</button></div><div className="back-stock-list">{history.slice(0, 4).map((item, index) => <article className="back-stock-row" key={item.id || item.clientTxId || item.identity + index}><div className="back-stock-main"><strong>{item.nama || item.jenis || backTxLabel(item.type) || 'Transaksi'}</strong><small>{item.kode || 'Multi-item'} · {item.entity || item.entitas || '—'} · {dateLabel(item.tanggal || item.tanggalTransaksi || item.date || item.createdAt || item.created_at || item.timestamp)}</small></div><span className={'back-status-pill ' + (backHistoryStatus(item.status || item.state || item.syncStatus) === 'DIBATALKAN' ? 'amber' : backHistoryStatus(item.status || item.state || item.syncStatus) === 'GAGAL' ? 'red' : 'green')}>{backHistoryStatus(item.status || item.state || item.syncStatus)}</span></article>)}</div></section>}
      </>}

      {tab === 'transaction' && <section className="back-transaction-layout">
        <div className="back-panel back-transaction-panel">
          <div className="back-panel-head"><div><h2>Input transaksi</h2><p>Catat pergerakan barang di Gudang Belakang</p></div><ShieldCheck size={19}/></div>
          <div className="back-transaction-types" aria-label="Jenis transaksi">
            {TX_TYPES.map(({ id, label, detail, icon: Icon }) => <button type="button" key={id} className={transactionType === id ? 'selected tx-' + id.toLowerCase() : ''} aria-pressed={transactionType === id} onClick={() => { if (transactionType !== id) setClientTxId(newClientTxId()); setTransactionType(id); setTransactionError(''); }}><Icon size={19}/><span><strong>{label}</strong><small>{detail}</small></span></button>)}
          </div>
          <div className="back-form-grid">
            <label className="back-field"><span>Entitas</span><select value={transactionEntity} onChange={(event) => { const nextEntity = event.target.value; if (nextEntity !== transactionEntity) setClientTxId(newClientTxId()); setTransactionEntity(nextEntity); setTransactionQuery(''); setTransactionError(''); }}><option value="CV">CV</option><option value="PT">PT</option><option value="BAHAN_BAKU">Bahan Baku</option></select></label>
            <label className="back-field"><span>Tanggal transaksi</span><input type="date" value={transactionDate} onChange={(event) => { const nextDate = event.target.value; if (nextDate !== transactionDate) setClientTxId(newClientTxId()); setTransactionDate(nextDate); }} /></label>
          </div>
          <div className="back-field back-item-picker">
            <label htmlFor="back-item-search">Cari barang dari stok Gudang Belakang</label>
            <div className="back-search"><Search size={17}/><input id="back-item-search" type="search" role="searchbox" aria-label="Cari barang" value={transactionQuery} onChange={(event) => setTransactionQuery(event.target.value)} placeholder="Nama barang atau kode barang" /></div>
            {transactionQuery.trim() && <div className="back-search-results">
              {transactionMatches.length ? transactionMatches.map((item) => <button type="button" key={item.identity} aria-label={'Tambah ' + (item.nama || item.kode)} onClick={() => addToCart(item)}><span><strong>{item.nama || item.kode}</strong><small>{item.kode} · {item.entity} · Stok {fmt(item.akhir)} {item.satuan}</small></span><Plus size={17}/></button>) : <p className="back-search-empty">Tidak ada barang BACK yang cocok untuk entitas ini.</p>}
            </div>}
          </div>
          <div className="back-cart-head"><div><h3>Keranjang ({cart.length})</h3><p>Maksimal 35 item dalam satu transaksi</p></div><span className="back-cart-count">{cart.length}/35</span></div>
          {cart.length ? <div className="back-cart-list">
            {cart.map((line, index) => <article className="back-cart-row" key={line.clientItemId}>
              <div className="back-cart-product"><strong>{line.nama || line.kode}</strong><small>{line.kode} · {line.satuan || 'Satuan tidak tersedia'}</small><small>Sisa stok entitas {transactionEntity.replace('_', ' ')}: {fmt(stock.find((item) => item.kode === line.kode)?.akhir ?? 0)} {line.satuan}</small></div>
              <label className="back-cart-qty"><span>Jumlah</span><input type="text" inputMode="decimal" pattern="[0-9]*[,.]?[0-9]*" aria-label={'Jumlah ' + (line.nama || line.kode)} value={line.qty} onChange={(event) => updateCartLine(index, { qty: event.target.value })}/></label>
              <label className="back-cart-note"><span>Keterangan (opsional)</span><input type="text" maxLength={240} aria-label={'Keterangan ' + (line.nama || line.kode)} value={line.keterangan} onChange={(event) => updateCartLine(index, { keterangan: event.target.value })} placeholder="Catatan item"/></label>
              <button type="button" className="back-remove-line" onClick={() => removeCartLine(index)} aria-label={'Hapus ' + (line.nama || line.kode)}><Trash2 size={17}/></button>
              {cartErrors[index] && <p className="back-line-error"><AlertCircle size={14}/>{cartErrors[index]}</p>}
            </article>)}
          </div> : <div className="back-empty back-cart-empty"><Package size={24}/><b>Belum ada barang dipilih</b><span>Cari barang pada stok Gudang Belakang untuk memulai transaksi.</span></div>}
          <div className="back-transaction-actions">
            <button type="button" className="back-secondary-action" onClick={clearDraft} disabled={!cart.length || submitting}><Trash2 size={16}/> Kosongkan</button>
            <button type="button" className="back-primary-action" onClick={() => setReviewOpen(true)} disabled={!cart.length || cart.length > 35 || cartHasErrors || !transactionDate || status !== 'online' || submitting}>Tinjau transaksi <ArrowUpFromLine size={16}/></button>
          </div>
          {transactionError && <div className="back-transaction-feedback is-error" role="alert"><AlertCircle size={17}/><span>{transactionError}</span></div>}
          {transactionSuccess && <div className="back-transaction-feedback is-success" role="status"><CheckCircle2 size={17}/><span>{transactionSuccess}</span></div>}
          {status !== 'online' && <div className="back-transaction-feedback is-warning" role="status"><WifiOff size={17}/><span>Transaksi memerlukan koneksi Gudang Belakang yang aktif. Draft tetap tersimpan di perangkat ini.</span></div>}
        </div>
        <aside className="back-transaction-aside">
          <section className="back-panel"><div className="back-panel-head"><div><h2>Ringkasan transaksi</h2><p>Periksa sebelum dikirim</p></div><Boxes size={18}/></div><div className="back-review-list"><div><span>Jenis</span><strong>{TX_TYPES.find((type) => type.id === transactionType)?.label}</strong></div><div><span>Entitas</span><strong>{transactionEntity.replace('_', ' ')}</strong></div><div><span>Tanggal</span><strong>{transactionDate}</strong></div><div><span>Jumlah item</span><strong>{cart.length} / 35</strong></div></div><p className="back-aside-note">Data transaksi hanya dikirim ke API Gudang Belakang. Tidak masuk ke antrean Gudang Depan.</p></section>
          <section className="back-panel"><div className="back-panel-head"><div><h2>Catatan keamanan</h2></div><ShieldCheck size={18}/></div><ul className="back-safety-list"><li>Pastikan entitas dan kode barang sesuai.</li><li>Jumlah keluar/rusak tidak boleh melebihi stok terakhir yang terbaca.</li><li>Server tetap memvalidasi dan dapat menolak transaksi.</li><li>Jika pengiriman gagal, draft dan ID transaksi dipertahankan untuk percobaan ulang.</li></ul></section>
        </aside>
      </section>}

      {tab === 'stock' && <section className="back-panel"><div className="back-panel-head"><div><h2>Daftar stok</h2><p>{fmt(filteredStock.length)} dari {fmt(stock.length)} item yang terbaca</p></div><Package size={19}/></div><div className="back-stock-tools"><label className="back-search"><Search size={16}/><input value={stockQuery} onChange={(event) => setStockQuery(event.target.value)} placeholder="Cari nama atau kode barang" aria-label="Cari stok"/></label><label className="back-select"><span className="sr-only">Filter entitas</span><select value={stockEntity} onChange={(event) => setStockEntity(event.target.value)}><option value="ALL">Semua entitas</option>{ENTITIES.map((entity) => <option key={entity.id} value={entity.id}>{entity.label}</option>)}</select><ChevronDown size={14}/></label></div>
        {filteredStock.length ? <div className="back-stock-list">{filteredStock.map((item) => <article className="back-stock-row" key={item.identity}><div className="back-stock-main"><strong>{item.nama || item.kode}</strong><small>{item.kode} · {item.entity} · {item.divisi || 'Tanpa divisi'}</small></div><div className="back-stock-qty"><b>{fmt(item.akhir)} <small>{item.satuan}</small></b><span className={'back-status-pill ' + (['AMAN','NORMAL'].includes(item.status) ? 'green' : ['HABIS','KRITIS','KOSONG'].includes(item.status) ? 'red' : 'amber')}>{item.status.replaceAll('_',' ')}</span></div></article>)}</div> : <div className="back-empty"><Package size={25}/><b>Belum ada item yang cocok</b><span>Periksa filter atau pastikan API mengembalikan data stok.</span></div>}
      </section>}

      {tab === 'history' && <section className="back-history-section"><div className="back-panel-head"><div><h2>Riwayat transaksi</h2><p>{history.length} transaksi read-back dari API Gudang Belakang</p></div><Clock3 size={19}/></div>{history.length ? <div className="back-history-list">{history.filter((item) => !isReplacedHistory(item)).map((item, index) => <article className="back-history-card" key={item.id || item.transactionId || item.clientTxId || item.identity + index}><header><span className="back-history-type">{backTxLabel(item.type || item.jenis)}</span><span className={'back-status-pill ' + (backHistoryStatus(item.status || item.state || item.syncStatus) === 'DIBATALKAN' ? 'amber' : backHistoryStatus(item.status || item.state || item.syncStatus) === 'GAGAL' ? 'red' : 'green')}>{backHistoryStatus(item.status || item.state || item.syncStatus)}</span></header><div className="back-history-main"><strong>{item.nama || item.name || item.jenis || item.kode || 'Transaksi'}</strong><small>{item.kode || 'Multi-item'} · {item.entity || item.entitas || '—'} · {dateLabel(item.tanggal || item.createdAt || item.timestamp)}{(item.satuan || item.unit) ? ' · ' + (item.satuan || item.unit) : ''}</small></div><div className="back-history-qty"><b>{fmt(item.qty)}{(item.satuan || item.unit) ? ' ' + (item.satuan || item.unit) : ''}</b></div>{item.keterangan && <p className="back-history-note">{item.keterangan}</p>}</article>)}</div> : <div className="back-empty"><Clock3 size={25}/><b>Belum ada riwayat yang ditampilkan</b><span>Endpoint riwayat belum mengembalikan baris transaksi untuk rentang yang diminta.</span></div>}</section>}

      <footer className="back-footer"><span>GUDANG69_PRODIS · Gudang Belakang</span><span>Data FRONT tidak digabungkan</span></footer>
    </main>

    <RubeeMiniFab onClick={() => setAgentOpen(true)} />
    {agentOpen && <div className="rubee-back-agent-overlay"><button type="button" className="rubee-back-agent-close" onClick={() => setAgentOpen(false)} aria-label="Tutup Rubee">Tutup Rubee ×</button><Suspense fallback={<div className="rounded-xl bg-slate-900 p-4 text-center text-sm text-teal-100">Memuat Rubee 69…</div>}><AIAssistantPage onNavigate={() => setAgentOpen(false)} warehouseId="BACK" /></Suspense></div>}
    {reviewOpen && <div className="back-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setReviewOpen(false); }}>
      <section className="back-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="back-confirm-title">
        <div className="back-confirm-head"><div><p className="back-kicker">KONFIRMASI PENGIRIMAN</p><h2 id="back-confirm-title">Kirim transaksi?</h2></div><button type="button" className="back-icon-btn" aria-label="Tutup konfirmasi" onClick={() => setReviewOpen(false)} disabled={submitting}><X size={17}/></button></div>
        <div className="back-confirm-summary"><span>{TX_TYPES.find((type) => type.id === transactionType)?.label}</span><strong>{transactionEntity.replace('_', ' ')} · {transactionDate}</strong><b>{cart.length} item</b></div>
        <div className="back-confirm-items">{cart.map((line) => <div key={line.clientItemId}><span>{line.nama || line.kode}<small>{line.kode} · Sisa stok: {fmt(stock.find((item) => item.kode === line.kode)?.akhir ?? 0)} {line.satuan}</small></span><strong>{fmt(parseQty(line.qty))} {line.satuan}</strong></div>)}</div>
        <p className="back-confirm-warning">Pastikan jenis transaksi, entitas, tanggal, dan jumlah barang sudah benar. Setelah dikirim, perubahan mengikuti proses pencatatan Gudang Belakang.</p>
        <div className="back-confirm-actions"><button type="button" className="back-secondary-action" onClick={() => setReviewOpen(false)} disabled={submitting}>Periksa lagi</button><button type="button" className="back-primary-action" onClick={() => void submitTransaction()} disabled={submitting}>{submitting ? <><RefreshCw size={16} className="back-spin"/> Mengirim...</> : <>Konfirmasi &amp; kirim <ArrowUpFromLine size={16}/></>}</button></div>
      </section>
    </div>}
  </div>;
}
