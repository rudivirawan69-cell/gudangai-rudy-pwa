import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertCircle, ArrowLeftRight, Boxes, ChevronDown, Clock3, Database, LayoutDashboard, Package, RefreshCw, Search, ShieldCheck, Snowflake, Wifi, WifiOff } from 'lucide-react';
import { createBackApi } from '../data/backApi.js';
import { normalizeBackStockItem, normalizeHistoryEntry } from '../data/warehouseNormalizer.js';
import './back-warehouse.css';

const SESSION_KEY = 'gudangai_supabase_session_v1';
const ENTITIES = [{ id: 'ALL', label: 'Semua entitas' }, { id: 'CV', label: 'CV' }, { id: 'PT', label: 'PT' }, { id: 'BAHAN_BAKU', label: 'Bahan Baku' }];
const safeMessage = (value) => {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.message;
  if (value && typeof value === 'object') return String(value.message || value.error?.message || value.code || 'Terjadi kesalahan saat membaca Gudang Belakang.');
  return value == null ? 'Terjadi kesalahan saat membaca Gudang Belakang.' : String(value);
};
const unwrap = (payload) => {
  const candidates = [payload?.data?.items, payload?.items, payload?.data?.stock, payload?.data?.rows, payload?.data];
  return candidates.find(Array.isArray) || [];
};
const fmt = (value) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(value) || 0);
const dateLabel = (value) => {
  if (!value) return 'Belum tersedia';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(date) + ' WIB';
};

function getApi() {
  return createBackApi({ getAuthToken: async () => {
    try { return String(JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')?.access_token || ''); }
    catch { return ''; }
  } });
}

export default function BackWarehouseApp({ onBack }) {
  const [tab, setTab] = useState('home');
  const [entity, setEntity] = useState('ALL');
  const [query, setQuery] = useState('');
  const [stock, setStock] = useState([]);
  const [history, setHistory] = useState([]);
  const [metadata, setMetadata] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [lastRead, setLastRead] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const api = getApi();
      const [health, meta, stocks, dash, logs] = await Promise.allSettled([
        api.health(), api.getSourceMetadata(), api.getAllStock(entity === 'ALL' ? {} : { entitas: entity }),
        api.getDashboardData(), api.getTransactionHistory({ days: 30 }),
      ]);
      if (health.status === 'rejected') throw health.reason;
      if (!(health.value?.ok || health.value?.success)) throw new Error('Health Gudang Belakang belum terverifikasi.');
      if (stocks.status === 'rejected') throw stocks.reason;
      const rawItems = unwrap(stocks.value);
      setStock(rawItems.map(normalizeBackStockItem).filter(Boolean));
      setMetadata(meta.status === 'fulfilled' ? meta.value : null);
      setDashboard(dash.status === 'fulfilled' ? dash.value : null);
      setHistory(logs.status === 'fulfilled' ? unwrap(logs.value).map((item) => normalizeHistoryEntry(item, 'BACK')).filter(Boolean) : []);
      setLastRead(stocks.value?.sourceReadAt || stocks.value?.data?.sourceReadAt || health.value?.data?.serverTime || new Date().toISOString());
      setStatus('online');
      const partial = [];
      if (meta.status === 'rejected') partial.push('metadata');
      if (dash.status === 'rejected') partial.push('dashboard');
      if (logs.status === 'rejected') partial.push('riwayat');
      if (partial.length) setError('Sebagian sumber belum dapat dibaca: ' + partial.join(', ') + '. Data stok tetap berasal dari API Gudang Belakang.');
    } catch (err) {
      setStatus('error'); setError(safeMessage(err));
    } finally { setBusy(false); }
  }, [entity]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return stock.filter((item) => !needle || [item.kode, item.nama, item.divisi, item.entity].some((v) => String(v || '').toLowerCase().includes(needle)));
  }, [stock, query]);
  const summary = useMemo(() => ({
    total: stock.length,
    aman: stock.filter((x) => ['AMAN', 'NORMAL'].includes(x.status)).length,
    waspada: stock.filter((x) => ['DI_BAWAH_AMAN', 'WASPADA'].includes(x.status)).length,
    kritis: stock.filter((x) => ['HABIS', 'KRITIS', 'KOSONG'].includes(x.status)).length,
    cv: stock.filter((x) => x.entity === 'CV').length,
    pt: stock.filter((x) => x.entity === 'PT').length,
    bb: stock.filter((x) => x.entity === 'BAHAN_BAKU').length,
  }), [stock]);
  const title = tab === 'home' ? 'Ringkasan' : tab === 'stock' ? 'Stok Cold Storage' : 'Riwayat Transaksi';

  return <div className="back-app">
    <header className="back-topbar">
      <div className="back-brand"><span className="back-brand-icon"><Snowflake size={22}/></span><div><strong>GUDANG BELAKANG</strong><small>{title} · Cold Storage</small></div></div>
      <div className="back-top-actions"><span className={'back-connection ' + status}>{status === 'online' ? <Wifi size={14}/> : status === 'loading' ? <Activity size={14}/> : <WifiOff size={14}/>} {status === 'online' ? 'Terhubung' : status === 'loading' ? 'Memeriksa' : 'Terputus'}</span><button className="back-icon-btn" onClick={() => void load()} disabled={busy} aria-label="Muat ulang"><RefreshCw size={17} className={busy ? 'back-spin' : ''}/></button></div>
    </header>
    <main className="back-main">
      <div className="back-welcome"><div><p className="back-kicker">AREA OPERASIONAL · BACK-2.1.0</p><h1>Gudang Belakang</h1><p>Pemantauan stok dan aktivitas cold storage.</p></div><button className="back-switch" onClick={onBack}><ArrowLeftRight size={15}/> Ganti gudang</button></div>
      {error && <div className={'back-alert ' + (status === 'error' ? 'is-error' : 'is-warning')}><AlertCircle size={17}/><span>{error}</span></div>}
      <section className="back-source-strip"><span><Database size={14}/> Sumber: Spreadsheet Gudang Belakang</span><span><Clock3 size={14}/> Baca: {dateLabel(lastRead)}</span></section>
      <nav className="back-tabs" aria-label="Navigasi Gudang Belakang">
        <button className={tab === 'home' ? 'active' : ''} onClick={() => setTab('home')}><LayoutDashboard size={17}/> Ringkasan</button>
        <button className={tab === 'stock' ? 'active' : ''} onClick={() => setTab('stock')}><Package size={17}/> Stok</button>
        <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}><Clock3 size={17}/> Riwayat</button>
      </nav>
      {tab === 'home' && <>
        <section className="back-metric-grid">
          <article className="back-metric back-metric-primary"><span>Total item terbaca</span><strong>{fmt(summary.total)}</strong><small>Data aktual API BACK</small></article>
          <article className="back-metric"><span><i className="dot green"/> Aman</span><strong>{fmt(summary.aman)}</strong><small>Di atas batas minimum</small></article>
          <article className="back-metric"><span><i className="dot amber"/> Waspada</span><strong>{fmt(summary.waspada)}</strong><small>Perlu dipantau</small></article>
          <article className="back-metric"><span><i className="dot red"/> Kritis / habis</span><strong>{fmt(summary.kritis)}</strong><small>Perlu tindak lanjut</small></article>
        </section>
        <section className="back-panel"><div className="back-panel-head"><div><h2>Komposisi entitas</h2><p>Jumlah baris item dari sumber Gudang Belakang</p></div><Boxes size={19}/></div><div className="back-entity-grid"><div><b>{summary.cv}</b><span>CV</span></div><div><b>{summary.pt}</b><span>PT</span></div><div><b>{summary.bb}</b><span>Bahan Baku</span></div></div></section>
        <section className="back-panel"><div className="back-panel-head"><div><h2>Status sumber data</h2><p>Hasil pembacaan layanan BACK</p></div><ShieldCheck size={19}/></div><div className="back-source-list"><div><span>Health endpoint</span><b className={status === 'online' ? 'ok' : 'bad'}>{status === 'online' ? 'Terhubung' : status === 'loading' ? 'Memeriksa' : 'Gagal'}</b></div><div><span>Metadata spreadsheet</span><b>{metadata ? 'Terbaca' : 'Belum tersedia'}</b></div><div><span>Dashboard Live</span><b>{dashboard ? 'Terbaca' : 'Belum tersedia'}</b></div><div><span>Riwayat transaksi</span><b>{history.length ? fmt(history.length) + ' baris' : 'Belum ada / belum tersedia'}</b></div></div></section>
        <div className="back-readonly-note"><ShieldCheck size={16}/> Mode aman: halaman ini hanya membaca data. Input transaksi belum diaktifkan.</div>
      </>}
      {tab === 'stock' && <section className="back-panel"><div className="back-panel-head"><div><h2>Daftar stok</h2><p>{fmt(filtered.length)} dari {fmt(stock.length)} item yang terbaca</p></div><Package size={19}/></div><div className="back-stock-tools"><label className="back-search"><Search size={16}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama atau kode barang"/></label><label className="back-select"><span className="sr-only">Filter entitas</span><select value={entity} onChange={(e) => setEntity(e.target.value)}>{ENTITIES.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</select><ChevronDown size={14}/></label></div>
        {filtered.length ? <div className="back-stock-list">{filtered.map((item) => <article className="back-stock-row" key={item.identity}><div className="back-stock-main"><strong>{item.nama || item.kode}</strong><small>{item.kode} · {item.entity} · {item.divisi || 'Tanpa divisi'}</small></div><div className="back-stock-qty"><b>{fmt(item.akhir)} <small>{item.satuan}</small></b><span className={'back-status-pill ' + (item.status === 'AMAN' ? 'green' : ['HABIS','KRITIS','KOSONG'].includes(item.status) ? 'red' : 'amber')}>{item.status.replaceAll('_',' ')}</span></div></article>)}</div> : <div className="back-empty"><Package size={25}/><b>Belum ada item yang cocok</b><span>Periksa filter atau pastikan API mengembalikan data stok.</span></div>}
      </section>}
      {tab === 'history' && <section className="back-panel"><div className="back-panel-head"><div><h2>Riwayat transaksi</h2><p>Aktivitas yang dikembalikan API Gudang Belakang</p></div><Clock3 size={19}/></div>{history.length ? <div className="back-stock-list">{history.map((item, index) => <article className="back-stock-row" key={item.id || item.clientTxId || item.identity + index}><div className="back-stock-main"><strong>{item.nama || item.jenis || item.type || 'Transaksi'}</strong><small>{item.kode || 'Multi-item'} · {item.entity || item.entitas || '—'} · {dateLabel(item.tanggal || item.timestamp || item.createdAt)}</small></div><div className="back-stock-qty"><b>{fmt(item.qty)}</b><span className="back-status-pill blue">{String(item.type || item.jenis || 'TERCATAT').toUpperCase()}</span></div></article>)}</div> : <div className="back-empty"><Clock3 size={25}/><b>Belum ada riwayat yang ditampilkan</b><span>Endpoint riwayat belum mengembalikan baris transaksi untuk rentang yang diminta.</span></div>}</section>}
      <footer className="back-footer"><span>GUDANG69_PRODIS · Gudang Belakang</span><span>Data FRONT tidak digabungkan</span></footer>
    </main>
  </div>;
}
