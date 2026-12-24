import React, { memo, useState, useRef, useCallback, useEffect, useMemo, useDeferredValue } from 'react';
import {
  Search, Trash2, Send, Loader2,
  Plus, Minus,
  PackagePlus, PackageMinus, AlertOctagon, Mic, Upload,
  QrCode, X, CheckCircle2, Clipboard, Image, Camera, Bell,
} from 'lucide-react';
import {
  extractTextFromPdf, extractTextFromImage, parseLinesFromText, validateItems, applyStockAwareFallback,
  detectEntityFromText, scanBarcodeFromVideo,
} from '../data/pdfValidate';
import {
  fetchStock, callBackendAction, stagePendingTransaction, stagePairedMutationQueue, getPendingQueue, pushNotification,
} from '../data/api';
import { searchMaster } from '../data/master';
import { useBootstrapRevision } from '../hooks/useBootstrapRevision';
import { searchLiveStock } from '../data/liveSearch';
import { readStoredSession, restoreSupabaseSession } from '../data/supabaseAuth';
import { createAgentMutationExecution, listAgentMutationDrafts, stageAgentMutationDraft, resolveAgentMutationDraft, updateAgentMutationDraftQuantity } from '../data/mutationDrafts';
import { buildMutationRecommendations } from '../../shared/mutationRecommendations.js';
import MutationRecommendationCard from '../components/MutationRecommendationCard';

const TX = [
  { id: 'masuk', label: 'Masuk', icon: PackagePlus },
  { id: 'keluar', label: 'Keluar', icon: PackageMinus },
  { id: 'rusak', label: 'Rusak', icon: AlertOctagon },
];

function todayStr() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function normalizeTransactionDate(value) {
  const raw = String(value || '').trim();
  if (/^\\d{4}-\\d{2}-\\d{2}$/.test(raw)) return raw;
  const m = raw.match(/^(\\d{1,2})[\\/.-](\\d{1,2})[\\/.-](\\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return todayStr();
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

const INPUT_DRAFT_KEY = 'gudangai_input_draft_v1';

export function persistInputDraft(draft) {
  if (!draft) return true;
  try {
    const serialized = JSON.stringify(draft);
    if (serialized.length > 500000) return false;
    localStorage.setItem(INPUT_DRAFT_KEY, serialized);
    return true;
  } catch (_) {
    // Draft persistence is best-effort; it must never block input or submission.
    return false;
  }
}

function loadInputDraft() {
  try {
    const raw = JSON.parse(localStorage.getItem(INPUT_DRAFT_KEY) || 'null');
    if (!raw || raw.version !== 1) return {};
    const cart = Array.isArray(raw.cart) ? raw.cart.slice(0, 500).map((item, index) => ({
      kode: String(item?.kode || ''),
      nama: String(item?.nama || ''),
      satuan: String(item?.satuan || 'Pack'),
      qty: item?.qty == null ? 0 : item.qty,
      keterangan: String(item?.keterangan || ''),
      unmatched: !!item?.unmatched,
      pdfReviewId: String(item?.pdfReviewId || ''),
      pdfSourceIndex: Number(item?.pdfSourceIndex) || 0,
      clientItemId: String(item?.clientItemId || ('CI-RESTORE-' + Date.now() + '-' + index)),
    })) : [];
    return {
      entity: raw.entity === 'PT' ? 'PT' : 'CV',
      txType: TX.some((t) => t.id === raw.txType) ? raw.txType : 'keluar',
      tanggal: normalizeTransactionDate(raw.tanggal),
      accuracy: raw.accuracy && typeof raw.accuracy === 'object' ? raw.accuracy : null,
      cart,
      pdfReview: Array.isArray(raw.pdfReview) ? raw.pdfReview.slice(0, 500) : [],
      reviewSourceLabel: String(raw.reviewSourceLabel || 'PDF'),
    };
  } catch (_) {
    return {};
  }
}

export default function InputPage({ onNavigate }) {
  const [initialDraft] = useState(loadInputDraft);
  const [entity, setEntity] = useState(initialDraft.entity || 'CV');
  const [txType, setTxType] = useState(initialDraft.txType || 'keluar');
  const [tanggal, setTanggal] = useState(initialDraft.tanggal || todayStr());
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState([]);
  const [stockCatalog, setStockCatalog] = useState([]);
  const [stockCatalogEntity, setStockCatalogEntity] = useState('');
  const [stockCatalogIsDemo, setStockCatalogIsDemo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusBanner, setStatusBanner] = useState(() => (initialDraft.cart?.length || initialDraft.pdfReview?.length) ? 'Draft transaksi dipulihkan dari perangkat.' : '');
  const [accuracy, setAccuracy] = useState(initialDraft.accuracy || null);
  const [cart, setCart] = useState(initialDraft.cart || []);
  const [pdfReview, setPdfReview] = useState(initialDraft.pdfReview || []);
  const [reviewLimit, setReviewLimit] = useState(30);
  const [reviewSourceLabel, setReviewSourceLabel] = useState(initialDraft.reviewSourceLabel || 'PDF');
  const [showPhotoSource, setShowPhotoSource] = useState(false);
  const [photoCameraOpen, setPhotoCameraOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [holdBusyId, setHoldBusyId] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const filePdfRef = useRef(null);
  const fileImgRef = useRef(null);
  const videoRef = useRef(null);
  const photoVideoRef = useRef(null);
  const photoStreamRef = useRef(null);
  const photoCanvasRef = useRef(null);
  const [scanning, setScanning] = useState(false);
  const [dense, setDense] = useState(() => {
    try { return (localStorage.getItem('gudangai_density') || 'comfortable') === 'compact'; } catch (_) { return false; }
  });
  const submittingRef = useRef(false);
  const cartRef = useRef(null);
  const scanAbortRef = useRef(false);
  const bootstrapRevision = useBootstrapRevision();
  const [agentDrafts, setAgentDrafts] = useState([]);
  const [agentDraftCount, setAgentDraftCount] = useState(0);
  const [mutationRecommendations, setMutationRecommendations] = useState([]);
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [recommendationError, setRecommendationError] = useState('');
  const [draftSavingId, setDraftSavingId] = useState('');
  const [draftPanelOpen, setDraftPanelOpen] = useState(false);
  const [draftLoading, setDraftLoading] = useState(false);
  const [activeMutationDraft, setActiveMutationDraft] = useState(null);
  const [mutationRows, setMutationRows] = useState([]);
  const [mutationSubmitting, setMutationSubmitting] = useState(false);
  const [mutationAppliedDraftId] = useState(null);

  const draftSnapshotRef = useRef(null);
  useEffect(() => {
    const draft = {
      version: 1, savedAt: Date.now(), entity, txType, tanggal, accuracy,
      cart, pdfReview, reviewSourceLabel,
    };
    draftSnapshotRef.current = draft;
    // Avoid synchronous JSON/localStorage work on every cart edit or server response.
    const timer = setTimeout(() => {
      if (!persistInputDraft(draft)) setStatusBanner('Draft terlalu besar, tidak tersimpan otomatis');
    }, 250);
    return () => clearTimeout(timer);
  }, [entity, txType, tanggal, accuracy, cart, pdfReview, reviewSourceLabel]);

  useEffect(() => {
    const flushDraft = () => persistInputDraft(draftSnapshotRef.current);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushDraft();
    };
    window.addEventListener('pagehide', flushDraft);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushDraft);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      // Page navigation unmounts the screen; flush the newest draft before leaving.
      flushDraft();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadStockCatalog = async () => {
      try {
        const list = await fetchStock(entity, { allowDemo: true });
        if (!cancelled && Array.isArray(list)) {
          setStockCatalog(list);
          setStockCatalogEntity(entity);
          setStockCatalogIsDemo(!!list.demo);
        }
      } catch (_) {
        if (!cancelled && !stockCatalog.length) { setStockCatalogEntity(entity); setStockCatalogIsDemo(false); }
      }
    };
    loadStockCatalog();
    window.addEventListener('gudangai-stock-refresh', loadStockCatalog);
    return () => {
      cancelled = true;
      window.removeEventListener('gudangai-stock-refresh', loadStockCatalog);
    };
  }, [entity]);
  const deferredQuery = useDeferredValue(query);
  useEffect(() => {
    if (!deferredQuery.trim()) { setHits((prev) => prev.length ? [] : prev); return; }
    const t = setTimeout(() => {
      const q = deferredQuery.trim();
      const live = searchLiveStock(stockCatalog, q);
      const staticHits = searchMaster(entity, q);
      const seen = new Set();
      const merged = [];
      for (const it of [...live, ...staticHits]) {
        const kode = String(it.kode || it.kodeBarang || '').trim();
        if (!kode || seen.has(kode)) continue;
        seen.add(kode);
        merged.push({ kode, nama: it.nama || '', satuan: it.satuan || 'Pack', divisi: it.divisi || '', stok: it.stok ?? it.stockAkhir });
      }
      setHits(merged.slice(0, 80));
    }, 180);
    return () => clearTimeout(t);
  }, [deferredQuery, entity, stockCatalog, bootstrapRevision]);

  const addToCart = useCallback((item, qty = 1) => {
    setCart((prev) => {
      const kode = item.kode;
      const idx = prev.findIndex((c) => c.kode === kode);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: +(next[idx].qty + qty).toFixed(2) };
        return next;
      }
      return [...prev, {
        kode: item.kode, nama: item.nama || item.name, satuan: item.satuan || 'Pack',
        qty: +qty || 1, keterangan: '',
        clientItemId: 'CI-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2, 9)),
      }];
    });
  }, []);

  const mergePdfIntoCart = useCallback((matched, review = []) => {
    const rows = [];
    for (const m of matched || []) {
      const kode = m.kode || m.match?.kode || m.match?.item?.kode || m.item?.kode || null;
      if (!kode) continue;
      const nama = m.nama || m.match?.nama || m.match?.item?.nama || m.name || m.nameFromPdf || kode;
      const satuan = m.satuan || m.match?.satuan || m.match?.item?.satuan || 'Pack';
      const qty = Number(m.qty) > 0 ? Number(m.qty) : 1;
      const existing = rows.find((c) => c.kode === kode);
      if (existing) existing.qty = +(existing.qty + qty).toFixed(2);
      else rows.push({ kode, nama, satuan, qty, pdfSourceIndex: Number(m.sourceIndex) || 0, keterangan: '', clientItemId: 'CI-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2, 9)) });
    }
    const unresolvedRows = (review || []).map((r, idx) => ({
      kode: '',
      nama: r.namaPdf || r.nameFromPdf || r.rawName || 'Item PDF tidak terbaca',
      satuan: '—',
      qty: Number(r.qty) || 0,
      keterangan: '',
      unmatched: true,
      pdfReviewIndex: idx,
      pdfReviewId: r.reviewId || '',
      pdfSourceIndex: Number(r.sourceIndex) || 0,
      clientItemId: 'CI-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2, 9)),
    }));
    setCart((prev) => {
      const next = [...prev];
      for (const r of rows) {
        const idx = next.findIndex((c) => c.kode === r.kode && c.kode);
        if (idx >= 0) next[idx] = { ...next[idx], qty: +(Number(next[idx].qty) + r.qty).toFixed(2) };
        else next.push(r);
      }
      for (const r of unresolvedRows) next.push(r);
      return next;
    });
    setTimeout(() => { try { cartRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }); } catch (_) {} }, 150);
  }, []);

  const runValidationPipeline = useCallback(async (text, lines = [], sourceLabel = 'Validasi', parsedRows = null, extractionIssues = []) => {
    if (!text || !String(text).trim()) { setStatusBanner('Tidak ada teks untuk divalidasi.'); return; }
    setBusy(true); setStatusBanner(''); setAccuracy(null);
    try {
      const detected = detectEntityFromText(text);
      const useEntity = detected || entity;
      if (detected && detected !== entity) setEntity(detected);
      const rows = Array.isArray(parsedRows) ? parsedRows : parseLinesFromText(text, lines);
      const safeExtractionIssues = Array.isArray(extractionIssues) ? extractionIssues : [];
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (!rows.length && !safeExtractionIssues.length) { setStatusBanner('Tidak ada baris barang terdeteksi dari ' + sourceLabel + '.'); return; }
      const validation = validateItems(rows, useEntity, { includeRawMaterials: sourceLabel === 'Foto' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      let stock = null;
      // Reuse the catalog already loaded for this entity; never race a slow fetch here.
      if (stockCatalog.length && stockCatalogEntity === useEntity && !stockCatalogIsDemo) {
        stock = stockCatalog;
      } else if (!stockCatalog.length) {
        try { stock = await fetchStock(useEntity, { allowDemo: false }); } catch (_) { stock = null; }
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
      const allRows = applyStockAwareFallback([
        ...(validation.matched || []),
        ...(validation.ambiguous || []),
        ...(validation.unmatched || []),
      ], useEntity, stock);
      const cleanRows = allRows
        .filter((m) => !/\b\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}\b/.test(String(m?.nameFromPdf || m?.rawName || '')))
        .filter((m) => !/\b(?:periode|period|minggu)\b.*\d{4}/i.test(String(m?.nameFromPdf || m?.rawName || '')));
      const matched = cleanRows.filter((m) => m.status === 'matched');
      const reviewRows = cleanRows.filter((m) => m.status !== 'matched');
      const amb = reviewRows.filter((m) => m.status === 'ambiguous');
      const un = reviewRows.filter((m) => m.status !== 'ambiguous');
      const reviewRunId = Date.now().toString(36);
      const review = [...amb, ...un, ...safeExtractionIssues.map((issue) => ({
        status: 'unmatched',
        rawName: issue.rawName || 'Baris rekap tidak terbaca',
        nameFromPdf: issue.rawName || 'Baris rekap tidak terbaca',
        qty: Number(issue.qty) || 0,
        note: issue.reason || 'Perlu pemeriksaan manual.',
        sourceLine: issue.sourceLine || '',
        sourceIndex: Number(issue.sourceIndex) || 0,
      }))].map((r, idx) => ({
        ...r,
        reviewId: 'PR-' + reviewRunId + '-' + idx,
        reviewNo: idx + 1,
        namaPdf: r.nameFromPdf || r.rawName || r.name || '',
        qty: Number(r.qty) || 0,
      }));
      const total = matched.length + amb.length + un.length + safeExtractionIssues.length;
      const acc = total ? Math.round((matched.length / total) * 100) : 0;
      setAccuracy({ pct: acc, matched: matched.length, skipped: 0, needPick: review.length, total });
      // Only confirmed master matches enter the transaction cart.
      // Unmatched/ambiguous rows are retained for manual mapping; nothing is silently dropped.
      mergePdfIntoCart(matched, review);
      setPdfReview(review);
      setReviewSourceLabel(sourceLabel === 'Foto' ? 'Foto' : sourceLabel === 'Tempel' ? 'Tempel' : 'PDF');
      const parts = [];
      if (matched.length) parts.push(matched.length + ' cocok');
      if (review.length) parts.push(review.length + ' perlu validasi');
      setStatusBanner(sourceLabel + ' ' + total + ' baris · ' + parts.join(' · ') + (safeExtractionIssues.length ? ' · ' + safeExtractionIssues.length + ' perlu cek foto/TOTAL' : ''));
    } catch (err) {
      setStatusBanner(err.message || 'Gagal memvalidasi ' + sourceLabel);
    } finally { setBusy(false); }
  }, [entity, mergePdfIntoCart, stockCatalog, stockCatalogEntity, stockCatalogIsDemo]);

  const updateQty = useCallback((clientItemId, delta) => setCart((prev) => prev.map((c) => c.clientItemId === clientItemId ? { ...c, qty: Math.max(0.01, +(Number(c.qty || 0) + delta).toFixed(2)) } : c)), []);
  const setQtyValue = useCallback((clientItemId, val) => {
    const normalized = String(val).replace(',', '.');
    if (normalized === '') { setCart((prev) => prev.map((c) => c.clientItemId === clientItemId ? { ...c, qty: '' } : c)); return; }
    const n = parseFloat(normalized); if (Number.isNaN(n)) return;
    setCart((prev) => prev.map((c) => c.clientItemId === clientItemId ? { ...c, qty: +n.toFixed(2) } : c));
  }, []);
  const removeCart = useCallback((clientItemId) => setCart((prev) => prev.filter((c) => c.clientItemId !== clientItemId)), []);
  const setKet = useCallback((clientItemId, val) => setCart((prev) => prev.map((c) => c.clientItemId === clientItemId ? { ...c, keterangan: val } : c)), []);

  const changeEntity = (nextEntity) => {
    if (nextEntity === entity) return;
    if (cart.length > 0) {
      setStatusBanner('Selesaikan atau kosongkan keranjang sebelum mengganti CV / PT.');
      return;
    }
    setEntity(nextEntity);
    setPdfReview([]);
    setReviewSourceLabel('PDF');
    setAccuracy(null);
    setStatusBanner('');
  };

  const changeTxType = (nextType) => {
    if (nextType === txType) return;
    if (cart.length > 0) {
      setStatusBanner('Selesaikan atau kosongkan keranjang sebelum mengganti jenis transaksi.');
      return;
    }
    setTxType(nextType);
    setStatusBanner('');
  };

  const onPdfPick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    setBusy(true); setStatusBanner('Membaca PDF…');
    try {
      const res = await extractTextFromPdf(f, (msg) => setStatusBanner(String(msg || 'Membaca PDF…')));
      if (res && res.ok === false) { setStatusBanner(res.error || 'Gagal baca PDF'); setBusy(false); return; }
      const text = res?.text || ''; const lines = res?.lines || [];
      if (!text.trim()) { setStatusBanner('PDF tidak berisi teks terbaca.'); setBusy(false); return; }
      await runValidationPipeline(text, lines, 'PDF');
    } catch (err) { setStatusBanner(err.message || 'Gagal baca PDF'); setBusy(false); }
  };

  const onImgPick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    setBusy(true); setStatusBanner('OCR foto…');
    try {
      const res = await extractTextFromImage(f, (msg) => setStatusBanner(String(msg || 'OCR foto…')));
      if (res && res.ok === false) { setStatusBanner(res.error || 'Gagal OCR foto'); setBusy(false); return; }
      const text = res?.text || ''; const lines = res?.lines || [];
      if (!text.trim()) { setStatusBanner('Foto tidak berisi teks terbaca. Coba foto lebih jelas.'); setBusy(false); return; }
      if (!res?.orderSummary?.ok) { setStatusBanner(res?.orderSummary?.error || 'Kolom TOTAL belum terbaca. Ambil ulang foto seluruh tabel.'); setBusy(false); return; }
      await runValidationPipeline(text, lines, 'Foto', res.orderSummary.items, res.orderSummary.issues);
    } catch (err) { setStatusBanner(err.message || 'Gagal OCR foto'); setBusy(false); }
  };

  useEffect(() => {
    return () => {
      try { photoStreamRef.current?.getTracks?.().forEach((t) => t.stop()); } catch (_) {}
      try { if (photoVideoRef.current) photoVideoRef.current.srcObject = null; } catch (_) {}
      try {
        const stream = videoRef.current?.srcObject;
        if (stream?.getTracks) stream.getTracks().forEach((t) => t.stop());
        if (videoRef.current) videoRef.current.srcObject = null;
      } catch (_) {}
    };
  }, []);

  const openPhotoCamera = async () => {
    setShowPhotoSource(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatusBanner('Kamera tidak didukung di perangkat ini. Gunakan Galeri.');
      return;
    }
    try {
      setBusy(true);
      setStatusBanner('Menyiapkan tampilan kamera…');
      setPhotoCameraOpen(true);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      setStatusBanner('Menyalakan kamera…');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      photoStreamRef.current = stream;
      const video = photoVideoRef.current;
      if (!video) throw new Error('Tampilan kamera belum siap');
      video.srcObject = stream;
      video.setAttribute('playsinline', 'true');
      video.muted = true;
      await video.play();
      await new Promise((resolve) => {
        if (video.readyState >= 2) resolve();
        else {
          const done = () => { video.removeEventListener('loadeddata', done); resolve(); };
          video.addEventListener('loadeddata', done, { once: true });
          setTimeout(resolve, 1500);
        }
      });
      setBusy(false);
      setStatusBanner('Kamera siap — arahkan ke daftar barang lalu tekan Ambil Foto.');
    } catch (err) {
      try { photoStreamRef.current?.getTracks?.().forEach((t) => t.stop()); } catch (_) {}
      photoStreamRef.current = null;
      setPhotoCameraOpen(false);
      setBusy(false);
      setStatusBanner(err?.name === 'NotAllowedError'
        ? 'Izin kamera ditolak. Aktifkan izin kamera di pengaturan browser/HP.'
        : (err?.message || 'Gagal membuka kamera.'));
    }
  };

  const closePhotoCamera = () => {
    try { photoStreamRef.current?.getTracks?.().forEach((t) => t.stop()); } catch (_) {}
    photoStreamRef.current = null;
    if (photoVideoRef.current) photoVideoRef.current.srcObject = null;
    setPhotoCameraOpen(false);
  };

  const capturePhotoAndValidate = async () => {
    const video = photoVideoRef.current;
    if (!video || video.readyState < 2) {
      setStatusBanner('Kamera belum siap. Tunggu beberapa saat.');
      return;
    }
    try {
      setBusy(true);
      setStatusBanner('Mengambil foto…');
      const canvas = photoCanvasRef.current || document.createElement('canvas');
      photoCanvasRef.current = canvas;
      const maxWidth = 2200;
      const scale = Math.min(1, maxWidth / (video.videoWidth || maxWidth));
      canvas.width = Math.max(1, Math.round((video.videoWidth || maxWidth) * scale));
      canvas.height = Math.max(1, Math.round((video.videoHeight || 1200) * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((b) => b ? resolve(b) : reject(new Error('Gagal membuat foto')), 'image/jpeg', 0.92);
      });
      closePhotoCamera();
      const file = new File([blob], 'gudangai-camera-' + Date.now() + '.jpg', { type: 'image/jpeg' });
      const res = await extractTextFromImage(file, (msg) => setStatusBanner(String(msg || 'OCR foto…')));
      if (res && res.ok === false) { setStatusBanner(res.error || 'Gagal OCR foto'); return; }
      const text = res?.text || '';
      const lines = res?.lines || [];
      if (!text.trim()) {
        setStatusBanner('Foto tidak berisi teks terbaca. Ambil foto ulang dengan pencahayaan dan fokus lebih baik.');
        return;
      }
      if (!res?.orderSummary?.ok) {
        setStatusBanner(res?.orderSummary?.error || 'Kolom TOTAL belum terbaca. Ambil foto ulang seluruh tabel.');
        return;
      }
      await runValidationPipeline(text, lines, 'Foto', res.orderSummary.items, res.orderSummary.issues);
    } catch (err) {
      closePhotoCamera();
      setStatusBanner(err?.message || 'Gagal mengambil / membaca foto');
    } finally {
      setBusy(false);
    }
  };

  const openPhotoGallery = () => {
    setShowPhotoSource(false);
    fileImgRef.current?.click();
  };

  const onPasteValidate = async () => { setShowPaste(false); await runValidationPipeline(pasteText, [], 'Tempel'); setPasteText(''); };

  const startScan = async () => {
    if (scanning) return;
    if (!navigator.mediaDevices?.getUserMedia) { setStatusBanner('Kamera tidak didukung di perangkat ini.'); return; }
    scanAbortRef.current = false; setScanning(true); setStatusBanner('Menyalakan kamera… arahkan ke barcode/QR');
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      const video = videoRef.current;
      if (!video) throw new Error('Video belum siap');
      video.srcObject = stream; video.setAttribute('playsinline', 'true'); video.muted = true; await video.play();
      await new Promise((r) => { if (video.readyState >= 2) r(); else video.onloadeddata = () => r(); });
      await new Promise((r) => setTimeout(r, 400));
      const deadline = Date.now() + 15000; let value = null; let lastErr = '';
      while (Date.now() < deadline && !scanAbortRef.current) {
        const res = await scanBarcodeFromVideo(video);
        if (res && res.ok && res.value) { value = res.value; break; }
        if (res && res.error && !/tidak ada barcode/i.test(res.error)) lastErr = res.error;
        await new Promise((r) => setTimeout(r, 350));
      }
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (video) video.srcObject = null;
      setScanning(false);
      if (value) {
        const live = searchLiveStock(stockCatalog, String(value));
        const st = searchMaster(entity, String(value));
        const s = new Set(); const found = [];
        for (const it of [...live, ...st]) { const k = String(it.kode || '').trim(); if (!k || s.has(k)) continue; s.add(k); found.push({ kode: k, nama: it.nama || '', satuan: it.satuan || 'Pack', divisi: it.divisi || '', stok: it.stok ?? it.stockAkhir }); }
        if (found[0]) { addToCart(found[0], 1); setStatusBanner('Barcode cocok: ' + found[0].nama); }
        else { setQuery(String(value)); setStatusBanner('Barcode tidak cocok master: ' + value); }
      } else if (!scanAbortRef.current) {
        setStatusBanner(lastErr || 'Tidak ada barcode terdeteksi (15 dtk). Coba lagi / pastikan cahaya cukup.');
      }
    } catch (err) {
      if (stream) try { stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
      if (videoRef.current) videoRef.current.srcObject = null;
      setScanning(false);
      setStatusBanner(err?.name === 'NotAllowedError' ? 'Izin kamera ditolak. Aktifkan kamera di pengaturan browser/HP.' : (err?.message || 'Gagal scan QR'));
    }
  };

  const stopScan = () => {
    scanAbortRef.current = true;
    try { const v = videoRef.current; const stream = v?.srcObject; if (stream?.getTracks) stream.getTracks().forEach((t) => t.stop()); if (v) v.srcObject = null; } catch (_) {}
    setScanning(false); setStatusBanner('Scan dibatalkan');
  };

  const startVoice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setStatusBanner('Suara tidak didukung. Pakai Chrome Android / Safari terbaru.'); return; }
    try {
      const rec = new SR(); rec.lang = 'id-ID'; rec.interimResults = false; rec.maxAlternatives = 5; rec.continuous = false;
      setStatusBanner('Mendengarkan… sebutkan nama barang'); setBusy(true);
      rec.onresult = (ev) => {
        const t = (ev.results?.[0]?.[0]?.transcript || '').trim(); setBusy(false);
        if (!t) { setStatusBanner('Tidak ada suara terdeteksi. Coba lagi.'); return; }
        setQuery(t);
        const live = searchLiveStock(stockCatalog, t);
        const st = searchMaster(entity, t);
        const s = new Set(); const found = [];
        for (const it of [...live, ...st]) { const k = String(it.kode || '').trim(); if (!k || s.has(k)) continue; s.add(k); found.push({ kode: k, nama: it.nama || '', satuan: it.satuan || 'Pack', divisi: it.divisi || '', stok: it.stok ?? it.stockAkhir }); }
        if (found[0]) { addToCart(found[0], 1); setStatusBanner('Suara cocok: ' + found[0].nama); }
        else if (found.length > 1) { setHits(found.slice(0, 80)); setStatusBanner('Suara: ' + t + ' — pilih dari daftar'); }
        else setStatusBanner('Suara: "' + t + '" — tidak cocok master. Ketik manual.');
      };
      rec.onerror = (ev) => {
        setBusy(false);
        const code = ev?.error || '';
        if (code === 'not-allowed') setStatusBanner('Izin mikrofon ditolak. Aktifkan di pengaturan.');
        else if (code === 'no-speech') setStatusBanner('Tidak ada suara. Coba lagi.');
        else setStatusBanner('Gagal rekam suara: ' + (code || 'error'));
      };
      rec.onend = () => { setBusy(false); };
      rec.start();
    } catch (err) { setBusy(false); setStatusBanner(err?.message || 'Gagal memulai rekaman suara'); }
  };

  const resolvePdfReview = useCallback((reviewId, item) => {
    if (!item?.kode) return;
    const review = pdfReview.find((r) => String(r.reviewId) === String(reviewId));
    setPdfReview((prev) => prev.filter((r) => String(r.reviewId) !== String(reviewId)));
    setCart((prev) => {
      const cleaned = prev.filter((x) => !(x.unmatched && String(x.pdfReviewId || '') === String(review?.reviewId || '')));
      const add = Number(review?.qty) || 0;
      const idx = cleaned.findIndex((x) => x.kode === item.kode);
      if (idx >= 0) {
        const next = [...cleaned];
        next[idx] = { ...next[idx], qty: +(Number(next[idx].qty) + add).toFixed(2) };
        return next;
      }
      return [...cleaned, {
        kode: item.kode,
        nama: item.nama || review?.namaPdf,
        satuan: item.satuan || 'Pack',
        qty: add,
        keterangan: '',
        pdfReviewId: review?.reviewId || '',
        pdfSourceIndex: Number(review?.sourceIndex) || 0,
        clientItemId: 'CI-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2, 9)),
      }];
    });
  }, [pdfReview]);

  const ignorePdfReview = useCallback((reviewId) => {
    const review = pdfReview.find((r) => String(r.reviewId) === String(reviewId));
    setPdfReview((prev) => prev.filter((r) => String(r.reviewId) !== String(reviewId)));
    if (review) {
      setCart((prev) => prev.filter((c) => !(c.unmatched && String(c.pdfReviewId || '') === String(review.reviewId || ''))));
      setAccuracy((prev) => prev
        ? { ...prev, skipped: Number(prev.skipped || 0) + 1, needPick: Math.max(0, Number(prev.needPick || 0) - 1) }
        : prev);
    }
  }, [pdfReview]);
  const onReviewPick = useCallback((reviewId, item) => resolvePdfReview(reviewId, item), [resolvePdfReview]);
  const onReviewIgnore = useCallback((reviewId) => ignorePdfReview(reviewId), [ignorePdfReview]);


  const loadAgentDrafts = useCallback(async (open = true) => {
    if (open) setDraftPanelOpen(true);
    setDraftLoading(true);
    try {
      let session = readStoredSession();
      if (!session?.access_token || !session?.user?.id) session = await restoreSupabaseSession();
      if (!session?.access_token || !session?.user?.id) throw new Error('Login Supabase diperlukan untuk melihat draft mutasi.');
      const rows = await listAgentMutationDrafts({ accessToken: session.access_token, status: 'PENDING_APPROVAL', limit: 50 });
      const mapped = rows.map((draft) => ({
        ...draft,
        draftId: draft.id,
        title: `Mutasi ${draft.source_entity} → ${draft.target_entity}: ${draft.item_name} (${draft.quantity} ${draft.unit})`,
        reason: draft.recommendation_reason || '',
      }));
      setAgentDrafts(mapped);
      setAgentDraftCount(mapped.length);
      if (open) setStatusBanner(`${mapped.length} draft mutasi menunggu pemeriksaan operator.`);
    } catch (error) {
      setAgentDrafts([]);
      setAgentDraftCount(0);
      setStatusBanner(error?.message || 'Draft mutasi gagal dimuat. Tidak ada transaksi yang dibuat.');
    } finally {
      setDraftLoading(false);
    }
  }, []);

  const loadMutationRecommendations = useCallback(async () => {
    setRecommendationLoading(true);
    setRecommendationError('');
    try {
      const payload = await callBackendAction('getAllStock', { entitas:'ALL' });
      if (payload?.success !== true || !Array.isArray(payload.items) ||
          Number(payload.count) !== payload.items.length) {
        throw new Error(payload?.error || payload?.code || 'Struktur stok live tidak valid.');
      }
      const result = buildMutationRecommendations(payload.items, {
        warehouseId:'FRONT',
        sourceReadAt:payload.sourceReadAt,
      });
      if (!result.ok) throw new Error(result.code || 'Timestamp stok live tidak valid.');
      setMutationRecommendations(result.recommendations);
    } catch (error) {
      setMutationRecommendations([]);
      setRecommendationError(error?.message || 'Rekomendasi mutasi gagal dihitung dari stok live.');
    } finally {
      setRecommendationLoading(false);
    }
  }, []);

  const createDraftFromRecommendation = async (recommendation) => {
    const readAtRaw = recommendation?.stockReadAt || recommendation?.sourceReadAt || '';
    const readAtMs = Date.parse(String(readAtRaw));
    if (!Number.isFinite(readAtMs)) {
      const msg = 'Waktu pembacaan stok live tidak valid. Muat ulang rekomendasi sebelum menyimpan draft.';
      setStatusBanner(msg);
      return { ok: false, error: msg };
    }
    const key = `FRONT:${recommendation.fromKode}:${recommendation.toKode}:${readAtMs}`;
    setDraftSavingId(key);
    try {
      let session = readStoredSession();
      if (!session?.access_token || !session?.user?.id) session = await restoreSupabaseSession();
      if (!session?.access_token || !session?.user?.id) throw new Error('Login Supabase diperlukan untuk menyimpan draft mutasi.');
      const result = await stageAgentMutationDraft({
        accessToken:session.access_token,
        userId:session.user.id,
        recommendation,
        idempotencyKey:key,
      });
      await loadAgentDrafts(false);
      setMutationRecommendations((items) => items.filter((item) => !(item.fromKode === recommendation.fromKode && item.toKode === recommendation.toKode)));
      setStatusBanner(result.created
        ? 'Draft rekomendasi mutasi tersimpan di Supabase. Belum ada transaksi atau perubahan stok.'
        : 'Draft dengan sumber stok yang sama sudah tersedia. Tidak ada transaksi atau perubahan stok.');
      return { ok: true };
    } catch (error) {
      const msg = error?.message || 'Draft rekomendasi gagal disimpan. Tidak ada transaksi yang dibuat.';
      setStatusBanner(msg);
      return { ok: false, error: msg };
    } finally {
      setDraftSavingId('');
    }
  };

  useEffect(() => {
    void loadMutationRecommendations();
  }, [loadMutationRecommendations, bootstrapRevision]);

  const openAgentDraft = (draft) => {
    if (!draft?.id || !draft?.sku || !draft?.target_sku) {
      setStatusBanner('Draft tidak memiliki identitas SKU berpasangan. Draft dipertahankan dan tidak dapat diproses.');
      return;
    }
    const qty = Number(draft.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setStatusBanner('Qty draft tidak valid. Tidak ada transaksi yang dibuat.');
      return;
    }
    setActiveMutationDraft({ ...draft, draftId: draft.id });
    setMutationRows([
      { id: 'source', entity: draft.source_entity, txType: 'keluar', kode: draft.sku, nama: draft.item_name, satuan: draft.unit, qty: String(qty), keterangan: `Mutasi keluar ke ${draft.target_entity}` },
      { id: 'target', entity: draft.target_entity, txType: 'masuk', kode: draft.target_sku, nama: draft.item_name, satuan: draft.unit, qty: String(qty), keterangan: `Mutasi masuk dari ${draft.source_entity}` },
    ]);
    setDraftPanelOpen(false);
  };
  const updateMutationRow = (id, field, value) => setMutationRows((rows) => rows.map((row) => (
    field === 'qty' ? { ...row, qty: value } : row.id === id ? { ...row, [field]: value } : row
  )));
  const rejectAgentDraft = async (draft) => {
    if (!draft?.id || draft.status !== 'PENDING_APPROVAL') return;
    setDraftLoading(true);
    try {
      let session = readStoredSession();
      if (!session?.access_token || !session?.user?.id) session = await restoreSupabaseSession();
      if (!session?.access_token || !session?.user?.id) throw new Error('Login Supabase diperlukan untuk menolak draft.');
      await resolveAgentMutationDraft({ accessToken: session.access_token, userId: session.user.id, draftId: draft.id, decision: 'REJECTED', note: 'Ditolak oleh operator melalui PWA GudangAI.' });
      await loadAgentDrafts(false);
      setStatusBanner('Draft ditolak. Tidak ada transaksi stok yang dibuat.');
    } catch (error) {
      setStatusBanner(error?.message || 'Draft gagal ditolak. Draft tetap tersimpan.');
    } finally {
      setDraftLoading(false);
    }
  };
  const finalizeAppliedMutationDraft = async () => {
    setStatusBanner('Penyelesaian draft belum tersedia dari sumber yang terverifikasi. Tidak ada perubahan transaksi.');
  };
  const submitMutationDraft = async () => {
    const draft = activeMutationDraft;
    if (!draft?.id || draft.status !== 'PENDING_APPROVAL' || mutationSubmitting) return;
    const sourceRow = mutationRows.find((row) => row.id === 'source');
    const targetRow = mutationRows.find((row) => row.id === 'target');
    const quantity = Number(sourceRow?.qty);
    const date = normalizeTransactionDate(tanggal);
    const expectedRows = [
      { id: 'source', entity: draft.source_entity, txType: 'keluar', kode: draft.sku },
      { id: 'target', entity: draft.target_entity, txType: 'masuk', kode: draft.target_sku },
    ];
    const rowsValid = mutationRows.length === 2 && Number.isFinite(quantity) && quantity > 0
      && Number(targetRow?.qty) === quantity
      && expectedRows.every((expected) => {
        const row = mutationRows.find((candidate) => candidate.id === expected.id);
        return row && row.entity === expected.entity && row.txType === expected.txType
          && String(row.kode || '').trim() === String(expected.kode || '').trim()
          && Number(row.qty) === quantity;
      });
    if (!rowsValid) {
      setStatusBanner('Qty operator harus lebih dari nol dan sama pada kedua sisi. Entitas, arah, serta SKU harus sesuai pasangan resmi.');
      return;
    }
    setMutationSubmitting(true);
    try {
      let session = readStoredSession();
      if (!session?.access_token || !session?.user?.id) session = await restoreSupabaseSession();
      if (!session?.access_token || !session?.user?.id) throw new Error('Login Supabase diperlukan untuk menyetujui mutasi.');

      const updatedDraft = await updateAgentMutationDraftQuantity({
        accessToken: session.access_token,
        draftId: draft.id,
        expectedStatus: draft.status,
        expectedUpdatedAt: draft.updated_at,
        quantity,
      });
      setActiveMutationDraft({ ...draft, ...updatedDraft });
      const livePayload = await callBackendAction('getAllStock', { entitas:'ALL' });
      if (livePayload?.success !== true || !Array.isArray(livePayload.items) ||
          Number(livePayload.count) !== livePayload.items.length) throw new Error('Stok live tidak tersedia atau strukturnya tidak valid. Persetujuan ditahan.');
      const stockReadAt = String(livePayload.sourceReadAt || '');
      if (!Number.isFinite(Date.parse(stockReadAt)) || new Date(Date.parse(stockReadAt)).toISOString() !== stockReadAt) {
        throw new Error('Timestamp pembacaan stok live tidak valid. Persetujuan ditahan.');
      }
      const liveStock = livePayload.items;
      const findLive = (entityCode, sku) => liveStock.find((item) => {
        const itemEntity = String(item.entitas || item.entity || '').toUpperCase();
        const itemSku = String(item.kode || item.kodeBarang || '').replace(/\s+/g, '').trim();
        return itemEntity === entityCode && itemSku === String(sku || '').replace(/\s+/g, '').trim();
      });
      const sourceLive = findLive(draft.source_entity, draft.sku);
      const targetLive = findLive(draft.target_entity, draft.target_sku);
      if (!sourceLive || !targetLive) throw new Error('SKU asal atau tujuan tidak ditemukan pada stok live. Tidak ada transaksi yang dibuat.');
      const liveSourceBalance = Number(sourceLive.stockAkhir ?? sourceLive.akhir ?? sourceLive.stok);
      const liveTargetBalance = Number(targetLive.stockAkhir ?? targetLive.akhir ?? targetLive.stok);
      if (!Number.isFinite(liveSourceBalance) || !Number.isFinite(liveTargetBalance)) {
        throw new Error('Saldo live salah satu sisi tidak dapat dibaca. Qty operator tetap tersimpan; periksa sumber stok sebelum menyetujui.');
      }
      const normalizeUnit = (value) => String(value || '').normalize('NFKC').toLocaleLowerCase('id-ID').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
      const unit = normalizeUnit(draft.unit);
      if (!unit || normalizeUnit(sourceLive.satuan || sourceLive.unit) !== unit ||
          normalizeUnit(targetLive.satuan || targetLive.unit) !== unit) {
        throw new Error('Satuan live kedua SKU tidak cocok dengan draft. Periksa satuan sebelum menyetujui mutasi.');
      }
      // Live balances, including low or negative values, are context only.
      // The official H:I pair and positive operator quantity govern the draft;
      // the paired backend action validates and writes both legs atomically.

      const sourceClientItemId = 'MUT-SRC-' + draft.id;
      const targetClientItemId = 'MUT-DST-' + draft.id;
      const { execution } = await createAgentMutationExecution({
        accessToken: session.access_token,
        approvedBy: session.user.id,
        draftId: draft.id,
        transactionDate: date,
        sourceClientItemId,
        targetClientItemId,
      });
      await stagePairedMutationQueue({
        executionId: execution.id,
        transactionDate: date,
        sourceEntity: draft.source_entity,
        targetEntity: draft.target_entity,
        quantity,
        sourceClientItemId,
        targetClientItemId,
        sourceItem: { kode: draft.sku, nama: sourceLive.nama || sourceLive.namaBarang || draft.item_name, satuan: sourceLive.satuan || sourceLive.unit || draft.unit },
        targetItem: { kode: draft.target_sku, nama: targetLive.nama || targetLive.namaBarang || draft.item_name, satuan: targetLive.satuan || targetLive.unit || draft.unit },
      });
      await resolveAgentMutationDraft({
        accessToken: session.access_token,
        userId: session.user.id,
        draftId: draft.id,
        decision: 'APPROVED',
        note: 'Disetujui operator setelah validasi pasangan H:I dan Qty operator ' + quantity + '; dua sisi disiapkan ke antrean sinkronisasi.',
      });
      setStatusBanner('Mutasi disetujui dengan Qty operator ' + quantity + '. Dua sisi tersimpan di Sinkronisasi; stok berubah hanya setelah aksi mutasi berpasangan dan read-back server terverifikasi.');
      setActiveMutationDraft(null);
      setMutationRows([]);
      await loadAgentDrafts(false);
      onNavigate?.('sync');
    } catch (error) {
      setStatusBanner(error?.message || 'Mutasi belum dapat disetujui. Draft dan stok tetap dipertahankan; periksa antrean sebelum mencoba lagi.');
    } finally {
      setMutationSubmitting(false);
    }
  };

  const handleMoveToHold = async (item, requestedQty = item?.qty) => {
    const id = String(item?.clientItemId || '');
    const qty = Number(requestedQty);
    if (!id || txType !== 'keluar' || !Number.isFinite(qty) || qty <= 0 || holdBusyId) return;
    const stockRow = stockCatalog.find((row) => String(row.kode || row.kodeBarang || '').trim().toUpperCase() === String(item.kode || '').trim().toUpperCase());
    const rawStock = stockRow?.stockAkhir ?? stockRow?.stok ?? stockRow?.sisa;
    if (stockCatalogEntity !== entity || stockCatalogIsDemo || rawStock == null || rawStock === '' || !Number.isFinite(Number(rawStock))) {
      setStatusBanner('Stok live belum terverifikasi. Item tetap berada di keranjang.');
      return;
    }
    if (qty <= Math.max(0, Number(rawStock))) { setStatusBanner('Stok sudah mencukupi. Item tidak perlu dipindahkan ke HOLD.'); return; }
    setHoldBusyId(id);
    try {
      const result = await callBackendAction('stageHoldFromPreflight', { kode: item.kode, entitas: entity, qty, tanggal, clientItemId: id, keterangan: '' });
      if (result?.success !== true || result?.status !== 'OPEN' || result?.readBack?.matched !== true || result?.mainSheetWrite !== false) {
        throw new Error(result?.error || result?.code || 'HOLD belum terkonfirmasi. Item tetap di keranjang.');
      }
      const latestCart = Array.isArray(draftSnapshotRef.current?.cart) ? draftSnapshotRef.current.cart : cart;
      const remaining = latestCart.filter((row) => String(row.clientItemId || '') !== id);
      const nextDraft = { ...(draftSnapshotRef.current || {}), version: 1, savedAt: Date.now(), entity, txType, tanggal, cart: remaining };
      draftSnapshotRef.current = nextDraft;
      persistInputDraft(nextDraft);
      setCart(remaining);
      setStatusBanner('Seluruh qty ' + qty + ' ' + (item.satuan || '') + ' dipindahkan ke HOLD. Tidak ada transaksi Barang Keluar yang ditulis.');
      window.dispatchEvent(new CustomEvent('gudangai-hold-changed', { detail: { clientItemId: id, holdId: result.holdId || result.transactionId } }));
    } catch (error) {
      setStatusBanner(error?.message || 'HOLD gagal diverifikasi. Item tetap di keranjang.');
      pushNotification({ type: 'warning', title: 'HOLD belum terkonfirmasi', body: error?.message || 'Item tetap berada di keranjang Input.' });
    } finally { setHoldBusyId(''); }
  };
  const handleSubmit = async () => {
    const unresolved = cart.filter((item) => (item.unmatched || !item.kode) && Number(item.qty) > 0);
    if (unresolved.length > 0) {
      setStatusBanner(`Masih ada ${unresolved.length} item PDF yang belum dipetakan. Pilih master atau abaikan sebelum dimasukkan ke antrean.`);
      return;
    }
    if (pdfReview.length > 0) {
      setStatusBanner(`Masih ada ${pdfReview.length} baris PDF/Foto yang perlu divalidasi sebelum dimasukkan ke antrean.`);
      return;
    }
    if (submittingRef.current || !cart.length) return;
    const orderedCart = [...cart].sort((a, b) => (Number(a.pdfSourceIndex) || 999999) - (Number(b.pdfSourceIndex) || 999999));
    const items = orderedCart.filter((item) => Number(item.qty) > 0).map((item) => ({
      kode: item.kode, nama: item.nama || '', satuan: item.satuan || '', qty: Number(item.qty),
      keterangan: item.keterangan || '', clientItemId: item.clientItemId,
    }));
    if (!items.length) {
      setStatusBanner('Tambahkan minimal satu item dengan jumlah lebih dari 0 sebelum melanjutkan.');
      return;
    }

    if (txType === 'keluar') {
      if (stockCatalogEntity !== entity || stockCatalogIsDemo || !stockCatalog.length) {
        setStatusBanner('Stok live belum terverifikasi untuk entitas ini. Refresh stok sebelum mengirim.');
        return;
      }
      const insufficient = items.filter((item) => {
        const row = stockCatalog.find((stock) => String(stock.kode || stock.kodeBarang || '').trim().toUpperCase() === String(item.kode || '').trim().toUpperCase());
        const rawStock = row?.stockAkhir ?? row?.stok ?? row?.sisa;
        return rawStock == null || rawStock === '' || !Number.isFinite(Number(rawStock)) || Number(item.qty) > Math.max(0, Number(rawStock));
      });
      if (insufficient.length) { setStatusBanner(insufficient.length + ' item belum memenuhi stok. Pindahkan seluruh qty item tersebut ke HOLD. Tidak ada bagian qty yang dikirim.'); return; }
    }
    if (items.some((item) => /\bHOLD\b/i.test(String(item.keterangan || '')))) {
      setStatusBanner('Hapus penanda HOLD dari keterangan. Catatan HOLD disimpan terpisah dan tidak ikut transaksi.');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const queueType = txType === 'masuk' ? 'barangMasuk' : txType === 'rusak' ? 'barangRusak' : 'barangKeluar';
      // Input stages only operator-approved clean rows. Sync writes them directly;
      // HOLD has already been separated into its append-only lane above.
      const stagedIds = await stagePendingTransaction({
        type: queueType, entity, tanggal, items, status: 'PENDING_REVIEW', autoSend: true,
      });
      const stagedSet = new Set((stagedIds || []).map(String));
      if (items.some((item) => !stagedSet.has(String(item.clientItemId)))) {
        throw new Error('Verifikasi antrean tidak lengkap. Keranjang dipertahankan agar tidak ada transaksi hilang.');
      }

      const submittedIds = new Set(items.map((item) => String(item.clientItemId || '')));
      const latestCart = Array.isArray(draftSnapshotRef.current?.cart) ? draftSnapshotRef.current.cart : cart;
      const remainingCart = latestCart.filter((item) => !submittedIds.has(String(item.clientItemId || '')) || !(Number(item.qty) > 0));
      const nextDraft = {
        ...(draftSnapshotRef.current || {}), version: 1, savedAt: Date.now(), entity, txType, tanggal,
        accuracy: null, cart: remainingCart, pdfReview: [], reviewSourceLabel: 'PDF',
      };
      draftSnapshotRef.current = nextDraft;
      persistInputDraft(nextDraft);
      setCart(remainingCart);
      setAccuracy(null);
      setPdfReview([]);
      setReviewSourceLabel('PDF');
      setStatusBanner(`${items.length} transaksi bersih tersimpan. Sinkronisasi mengirim otomatis melalui BulkTransaction.`);
      onNavigate?.('sync');
    } catch (error) {
      const message = error?.message || 'Antrean tidak tersimpan. Item tetap ada di keranjang.';
      setStatusBanner(message);
      pushNotification({ type: 'warning', title: 'Input belum berhasil diserahkan', body: message + ' Draft input tetap dipertahankan.' });
    } finally {
      setSubmitting(false);
      submittingRef.current = false;
    }
  };


  return (
    <div className="input-page pb-28 space-y-4 overflow-x-hidden w-full max-w-full box-border">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-extrabold flex items-center gap-2 text-slate-900">
          <span className="page-title-icon"><PackagePlus className="w-5 h-5" aria-hidden="true" /></span> Input
        </h1>
        <button type="button" onClick={() => { void loadAgentDrafts(true); void loadMutationRecommendations(); }} aria-label="Notifikasi Mutasi" className="relative flex size-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700">
          <Bell className="size-4" />
          {agentDraftCount + mutationRecommendations.length > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-rose-600 px-1 text-[10px] font-extrabold leading-4 text-white">{agentDraftCount + mutationRecommendations.length}</span>}
        </button>
        <button type="button" onClick={() => {
          const next = !dense;
          setDense(next);
          try { localStorage.setItem('gudangai_density', next ? 'compact' : 'comfortable'); } catch (_) {}
        }} className="text-[10px] font-semibold px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 shadow-sm">
          {dense ? 'Grid padat' : 'Grid longgar'}
        </button>
      </div>

      {draftPanelOpen && <div className="fixed inset-0 z-[70] flex min-h-[100dvh] w-full items-start justify-center overflow-y-auto bg-[var(--bg-app)] p-0" role="dialog" aria-modal="true" aria-label="Draft Agent menunggu persetujuan">
        <section className="mutation-draft-page min-h-[100dvh] w-full max-w-none bg-[var(--bg-elevated)] p-4 shadow-none sm:p-6">
          <div className="flex items-center justify-between gap-3"><h2 className="text-base font-extrabold text-slate-900">Notifikasi Mutasi CV ↔ PT</h2><button type="button" onClick={() => setDraftPanelOpen(false)} aria-label="Tutup draft" className="rounded-lg p-2"><X className="size-4" /></button></div>
          {recommendationLoading && <p className="py-3 text-sm text-slate-500">Memeriksa stok CV dan PT dari sumber live…</p>}
          {recommendationError && <p className="py-3 text-sm text-amber-700">Rekomendasi belum tersedia: {recommendationError}</p>}
          {mutationRecommendations.length > 0 && <section className="mt-3 space-y-3">
            <h3 className="text-sm font-extrabold text-slate-800">Rekomendasi baru · Gudang Depan</h3>
            {mutationRecommendations.map((item) => {
              const key = `FRONT:${item.fromKode}:${item.toKode}:${Date.parse(item.stockReadAt)}`;
              return <MutationRecommendationCard
                key={key}
                item={item}
                saving={draftSavingId === key}
                disabled={recommendationLoading}
                onSaveDraft={createDraftFromRecommendation}
              />;
            })}
          </section>}
          {draftLoading && <p className="py-4 text-sm text-slate-500">Memuat antrean draft…</p>}
          {!draftLoading && !agentDrafts.length && !mutationRecommendations.length && !recommendationLoading && <p className="py-5 text-sm text-slate-500">Belum ada rekomendasi atau draft mutasi yang menunggu pemeriksaan.</p>}
          <div className="mt-3 space-y-3">{agentDrafts.map((draft) => <article key={draft.draftId || draft.id} className="rounded-xl border border-slate-200 p-3">
            <p className="text-sm font-bold text-slate-900">{draft.title || draft.draftId}</p><p className="mt-1 text-xs text-slate-600">{draft.reason || draft.reasonText || ''}</p>
            <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => openAgentDraft(draft)} disabled={draftLoading} className="rounded-lg bg-cyan-700 px-3 py-2 text-xs font-bold text-white">Periksa Draft</button><button type="button" onClick={() => void rejectAgentDraft(draft)} disabled={draftLoading || mutationAppliedDraftId === String(draft.draftId || draft.id || '')} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700">Tolak</button></div>
          </article>)}</div>
        </section>
      </div>}
      {activeMutationDraft && <section className="mutation-review-page fixed inset-0 z-[75] min-h-[100dvh] w-full overflow-y-auto overscroll-contain bg-[var(--bg-app)] p-4 pb-28 sm:p-6" aria-label="Pemeriksaan draft mutasi">
        <div className="flex items-start justify-between gap-2"><div><h2 className="text-sm font-extrabold text-cyan-950">Pemeriksaan Mutasi CV ↔ PT · Mode Batch</h2><p className="text-xs text-cyan-900">{activeMutationDraft.title || activeMutationDraft.draftId}</p></div><button type="button" onClick={() => { setActiveMutationDraft(null); setMutationRows([]); }} className="rounded-lg p-1" aria-label="Tutup draft"><X className="size-4" /></button></div>
        <label className="mt-3 block text-xs font-bold text-cyan-950">Tanggal transaksi<input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} className="mt-1 w-full rounded-lg border border-cyan-200 bg-white p-2 text-sm text-slate-900" /></label>
        {mutationRows.map((row, index) => <div key={row.id} className="mt-3 rounded-xl border border-cyan-200 bg-white p-3">
          <p className="text-xs font-extrabold text-slate-700">Langkah {index + 1} · {row.txType === 'masuk' ? 'Barang masuk' : 'Barang keluar'}</p>
          <div className="mt-2 grid grid-cols-2 gap-2"><label className="text-[11px] font-semibold text-slate-600">Entitas<select value={row.entity} onChange={(e) => updateMutationRow(row.id,'entity',e.target.value)} className="mt-1 w-full rounded-lg border p-2 text-sm"><option>CV</option><option>PT</option></select></label>
          <label className="text-[11px] font-semibold text-slate-600">Qty<input type="number" min="0.01" step="any" value={row.qty} onChange={(e) => updateMutationRow(row.id,'qty',e.target.value)} className="mt-1 w-full rounded-lg border p-2 text-sm" /></label></div>
          <p className="mt-2 text-xs text-slate-700">{row.kode} · {row.nama}</p><p className="mt-1 text-[11px] text-slate-500">{row.keterangan}</p>
        </div>)}
        <p className="mt-3 text-[11px] text-cyan-950">Persetujuan membuat dua antrean terpisah. Stok berubah hanya setelah sinkronisasi dan read-back server; kegagalan satu sisi akan ditahan untuk rekonsiliasi.</p>
        {mutationAppliedDraftId === String(activeMutationDraft.draftId || activeMutationDraft.id || '') ? <button type="button" onClick={() => void finalizeAppliedMutationDraft()} disabled={mutationSubmitting} className="mt-3 w-full rounded-xl bg-amber-700 px-4 py-3 text-sm font-extrabold text-white disabled:opacity-50">{mutationSubmitting ? 'Menyelesaikan draft…' : 'SELESAIKAN STATUS DRAFT (TRANSAKSI SUDAH APPLIED)'}</button> : <button type="button" onClick={() => void submitMutationDraft()} disabled={mutationSubmitting || !activeMutationDraft} className="mt-3 w-full rounded-xl bg-cyan-700 px-4 py-3 text-sm font-extrabold text-white disabled:opacity-50">{mutationSubmitting ? 'Memeriksa stok & menyiapkan…' : 'SETUJUI & SIAPKAN 2 TRANSAKSI'}</button>}
      </section>}
      <section className="input-control-card" aria-label="Kontrol transaksi">
        <label className="input-date-control">
          <span className="sr-only">Tanggal transaksi</span>
          <input type="date" value={normalizeTransactionDate(tanggal)} onChange={(e) => setTanggal(normalizeTransactionDate(e.target.value))}
            aria-label="Tanggal transaksi"
            className="input-date-field" />
        </label>
        <div className="input-entity-control" role="group" aria-label="Entitas">
          {['CV', 'PT'].map((e) => (
            <button key={e} type="button" onClick={() => changeEntity(e)}
              aria-pressed={entity === e}
              className={`input-entity-btn ${entity === e ? 'is-active' : ''}`}>{e}</button>
          ))}
        </div>

      </section>

      <div className="input-tx-segmented grid grid-cols-3 gap-3.5 sm:gap-4" role="group" aria-label="Jenis transaksi">
        {TX.map((t) => {
          const Icon = t.icon;
          const on = txType === t.id;
          const accentClass = t.id === 'masuk' ? 'tx-masuk' : t.id === 'rusak' ? 'tx-rusak' : 'tx-keluar';
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => changeTxType(t.id)}
              aria-pressed={on}
              className={`input-tx-btn ${accentClass}${on ? ' is-active' : ''}`}
            >
              <span className="input-tx-icon">
                <Icon className="w-5 h-5" strokeWidth={on ? 2.25 : 2} />
              </span>
              <span className="input-tx-label">{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="input-source-methods grid grid-cols-5 gap-2.5" role="group" aria-label="Metode input">
        <button type="button" onClick={() => filePdfRef.current?.click()} disabled={busy}
          className="input-method-card input-method-pdf rounded-2xl bg-white border border-slate-200 shadow-sm py-3 flex flex-col items-center gap-1.5 disabled:opacity-50">
          <span className="input-method-icon input-method-icon-pdf w-9 h-9 rounded-xl bg-violet-50 border border-violet-100 flex items-center justify-center">
            <Upload className="w-5 h-5 text-violet-600" />
          </span>
          <span className="text-[11px] font-semibold text-slate-700">PDF</span>
        </button>
        <button type="button" onClick={() => setShowPhotoSource(true)} disabled={busy}
          className="input-method-card input-method-foto rounded-2xl bg-white border border-slate-200 shadow-sm py-3 flex flex-col items-center gap-1.5 disabled:opacity-50">
          <span className="input-method-icon input-method-icon-foto w-9 h-9 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center">
            <Image className="w-5 h-5 text-amber-600" />
          </span>
          <span className="text-[11px] font-semibold text-slate-700">Foto</span>
        </button>
        <button type="button" onClick={startScan} disabled={busy || scanning}
          className="input-method-card input-method-qr rounded-2xl bg-white border border-slate-200 shadow-sm py-3 flex flex-col items-center gap-1.5 disabled:opacity-50">
          <span className="input-method-icon input-method-icon-qr w-9 h-9 rounded-xl bg-cyan-50 border border-cyan-100 flex items-center justify-center">
            <QrCode className="w-5 h-5 text-cyan-600" />
          </span>
          <span className="text-[11px] font-semibold text-slate-700">QR</span>
        </button>
        <button type="button" onClick={startVoice} disabled={busy}
          className="input-method-card input-method-suara rounded-2xl bg-white border border-slate-200 shadow-sm py-3 flex flex-col items-center gap-1.5 disabled:opacity-50">
          <span className="input-method-icon input-method-icon-suara w-9 h-9 rounded-xl bg-rose-50 border border-rose-100 flex items-center justify-center">
            <Mic className="w-5 h-5 text-rose-600" />
          </span>
          <span className="text-[11px] font-semibold text-slate-700">Suara</span>
        </button>
        <button type="button" onClick={() => setShowPaste(true)} disabled={busy}
          className="input-method-card input-method-tempel rounded-2xl bg-white border border-slate-200 shadow-sm py-3 flex flex-col items-center gap-1.5 disabled:opacity-50">
          <span className="input-method-icon input-method-icon-tempel w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center">
            <Clipboard className="w-5 h-5 text-indigo-600" />
          </span>
          <span className="text-[11px] font-semibold text-slate-700">Tempel</span>
        </button>
      </div>

      <input ref={filePdfRef} type="file" accept="application/pdf" className="hidden" onChange={onPdfPick} />
      <input ref={fileImgRef} type="file" accept="image/*" className="hidden" onChange={onImgPick} />

      {showPhotoSource && (
        <div className="fixed inset-0 z-40 bg-black/45 flex items-end justify-center p-0">
          <div className="w-full max-w-lg rounded-t-3xl bg-white p-4 pb-6 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-base font-extrabold text-slate-900">Input Foto</p>

              </div>
              <button type="button" onClick={() => setShowPhotoSource(false)} className="p-2 rounded-xl bg-slate-100 text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" onClick={openPhotoCamera}
                className="rounded-2xl border border-cyan-200 bg-cyan-50 py-4 flex flex-col items-center gap-2 text-cyan-800 font-bold">
                <span className="w-11 h-11 rounded-xl bg-white flex items-center justify-center shadow-sm">
                  <Camera className="w-5 h-5 text-cyan-600" />
                </span>
                <span className="text-sm">Kamera</span>
                <span className="text-[10px] font-medium text-cyan-700">Foto langsung</span>
              </button>
              <button type="button" onClick={openPhotoGallery}
                className="rounded-2xl border border-amber-200 bg-amber-50 py-4 flex flex-col items-center gap-2 text-amber-800 font-bold">
                <span className="w-11 h-11 rounded-xl bg-white flex items-center justify-center shadow-sm">
                  <Upload className="w-5 h-5 text-amber-600" />
                </span>
                <span className="text-sm">Galeri</span>
                <span className="text-[10px] font-medium text-amber-700">Pilih foto</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama atau kode barang"
          className="w-full rounded-xl bg-white border border-slate-200 text-slate-900 pl-9 pr-3 py-2.5 text-sm shadow-sm" />
      </div>

      {hits.length > 0 && (
        <div data-testid="input-search-results" className="rounded-xl border border-slate-200 bg-white shadow-sm max-h-64 overflow-y-auto divide-y divide-slate-100">
          {hits.map((h) => (
            <button key={h.kode} type="button" onClick={() => { addToCart(h, 1); setQuery(''); setHits([]); }}
              className="w-full text-left px-3 py-2.5 hover:bg-cyan-50 flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-slate-800">{h.nama}</p>
                <p className="text-[11px] text-slate-500">{h.kode} · {h.satuan}{h.stok != null ? ` · stok ${h.stok}` : ''}</p>
              </div>
              <Plus className="w-4 h-4 text-cyan-600" />
            </button>
          ))}
        </div>
      )}

      {(statusBanner || busy) && (
        <div className={`rounded-xl px-3 py-2 text-sm flex items-center gap-2 shadow-sm ${
          busy ? 'bg-cyan-50 text-cyan-800 border border-cyan-200' : 'bg-white text-slate-700 border border-slate-200'
        }`}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
          <span>{statusBanner || 'Memproses…'}</span>
        </div>
      )}

      {pdfReview.length > 0 && (
        <div className="space-y-3">
          <div>
            <p className="text-sm font-bold text-slate-900">Validasi {reviewSourceLabel} — {pdfReview.length} baris perlu dicocokkan</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {reviewSourceLabel === 'Foto'
                ? 'Pembacaan memakai kolom TOTAL. Baris yang tidak jelas atau tidak cocok master ditahan untuk pemeriksaan manual.'
                : 'Nomor di PDF diabaikan. Urutan mengikuti PDF dan nomor di aplikasi dibuat ulang mulai 1.'}
            </p>
          </div>
          {pdfReview.slice(0, reviewLimit).map((r) => (
            <PdfReviewRow key={r.reviewId || r.sourceIndex} row={r} entity={entity} stockCatalog={stockCatalog} onPick={onReviewPick} onIgnore={onReviewIgnore} />
          ))}
          {pdfReview.length > reviewLimit && <button type="button" onClick={() => setReviewLimit((prev) => Math.min(pdfReview.length, prev + 30))} className="text-xs font-semibold text-cyan-700">Tampilkan lebih ({pdfReview.length - reviewLimit})</button>}
        </div>
      )}

      {cart.length > 0 && (
        <div ref={cartRef} className={`${dense ? 'space-y-2' : 'space-y-3'} pb-20`}>
          <div className="input-cart-header flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-slate-900">Keranjang ({cart.length})</p>
            <button type="button" onClick={() => setCart([])} className="input-cart-clear text-xs text-rose-300 font-semibold">Kosongkan</button>
          </div>
          {cart.map((c) => {
            const stockRow = stockCatalogEntity === entity && !stockCatalogIsDemo
              ? stockCatalog.find((row) => String(row.kode || row.kodeBarang || '').trim().toUpperCase() === String(c.kode || '').trim().toUpperCase())
              : null;
            return <CartRow key={c.clientItemId} item={c} stockRow={stockRow} isOutbound={txType === 'keluar'} holdBusy={holdBusyId === c.clientItemId} onMoveToHold={handleMoveToHold} onUpdateQty={updateQty} onSetQty={setQtyValue} onRemove={removeCart} onSetKet={setKet} />;
          })}
          <div className="fixed bottom-16 left-0 right-0 px-4 z-20">
            <button type="button" onClick={handleSubmit} disabled={submitting || !cart.some((item) => Number(item.qty) > 0)}
              className="w-full py-3 rounded-2xl bg-cyan-600 text-white font-bold shadow-lg flex items-center justify-center gap-2 disabled:opacity-50">
              {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
              {submitting ? 'Menyerahkan ke Sinkronisasi…' : `Kirim ${cart.filter((item) => Number(item.qty) > 0).length} item`}
            </button>
          </div>
        </div>
      )}

      {photoCameraOpen && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 bg-black/80 text-white">
            <div>
              <p className="text-sm font-bold">Kamera Foto</p>
              <p className="text-[10px] text-slate-300">Pastikan seluruh tabel barang masuk frame.</p>
            </div>
            <button type="button" onClick={closePhotoCamera} className="p-2 rounded-xl bg-white/10">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center bg-black overflow-hidden">
            <video ref={photoVideoRef} className="w-full max-h-full object-contain" playsInline muted />
          </div>
          <div className="p-5 pb-8 bg-black/90">
            <button type="button" onClick={capturePhotoAndValidate} disabled={busy}
              className="w-full py-3.5 rounded-2xl bg-white text-slate-900 font-extrabold shadow-lg disabled:opacity-50">
              {busy ? 'Memproses…' : 'Ambil Foto & Validasi'}
            </button>
          </div>
        </div>
      )}

      {scanning && (
        <div className="rounded-xl overflow-hidden border border-slate-700">
          <video ref={videoRef} className="w-full aspect-video bg-black" playsInline muted />
          <div className="flex items-center justify-between px-3 py-2 bg-slate-900">
            <span className="text-xs text-cyan-200 font-medium">Arahkan ke barcode / QR</span>
            <button type="button" onClick={stopScan} className="text-xs font-bold text-rose-300 px-2 py-1 rounded-lg bg-slate-800">Stop</button>
          </div>
        </div>
      )}


      {showPaste && (
        <div className="fixed inset-0 z-30 bg-black/40 flex items-end justify-center">
          <div className="bg-white rounded-t-2xl w-full max-w-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-base font-extrabold text-slate-900">Paste</p>
                <p className="text-[11px] text-slate-500 mt-0.5">Tempel teks order. Validasi sama seperti PDF / Foto.</p>
              </div>
              <button type="button" onClick={() => setShowPaste(false)}><X className="w-5 h-5" /></button>
            </div>
            <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={10}
              autoFocus
              className="w-full border border-slate-300 rounded-2xl p-3 text-sm text-slate-900 bg-white shadow-inner resize-y"
              placeholder={"Tempel teks order di sini…\nContoh:\n1. Ayam Fillet Paha 18\n2. Daging Slice Lowfat 6"} />
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowPaste(false)} className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold">Batal</button>
              <button type="button" onClick={onPasteValidate} disabled={busy || !pasteText.trim()}
                className="flex-1 py-2.5 rounded-xl bg-cyan-600 text-white text-sm font-semibold disabled:opacity-50">Validasi</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
  }

const CartRow = memo(function CartRow({ item, stockRow, isOutbound, holdBusy, onMoveToHold, onUpdateQty, onSetQty, onRemove, onSetKet }) {
  const [value, setValue] = useState(String(item.qty ?? ''));
  useEffect(() => setValue(String(item.qty ?? '')), [item.qty]);
  useEffect(() => {
    const timer = setTimeout(() => onSetQty(item.clientItemId, value), 150);
    return () => clearTimeout(timer);
  }, [value, item.clientItemId, onSetQty]);
  const commit = () => onSetQty(item.clientItemId, value);
  const rawStock = stockRow?.stockAkhir ?? stockRow?.stok ?? stockRow?.sisa;
  const hasLiveStock = rawStock != null && rawStock !== '' && Number.isFinite(Number(rawStock));
  const available = hasLiveStock ? Math.max(0, Number(rawStock)) : null;
  const requested = Number(value);
  const shortage = isOutbound && hasLiveStock && Number.isFinite(requested) && requested > available && requested > 0;
  return <div className={`input-cart-row rounded-xl bg-white border shadow-sm p-3 space-y-2 ${item.unmatched ? 'border-orange-300 bg-orange-50/60' : 'border-slate-200'}`}>
    <div className="flex items-start justify-between gap-2"><div><p className="cart-item-name text-sm font-semibold text-slate-800">{item.nama}</p>{item.unmatched ? <p className="cart-item-warning text-[11px] font-bold text-orange-700">Tidak cocok master — pilih master atau abaikan</p> : <p className="cart-item-meta text-[11px] text-slate-500">{item.kode} · {item.satuan}</p>}</div><button type="button" onClick={() => onRemove(item.clientItemId)} className="cart-item-remove min-w-[44px] min-h-[44px] flex items-center justify-center text-rose-500"><Trash2 className="w-4 h-4" /></button></div>
    <div className="flex items-center gap-2"><button type="button" onClick={() => onUpdateQty(item.clientItemId, -1)} className="cart-item-stepper w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg bg-slate-200 text-slate-800 flex items-center justify-center shrink-0"><Minus className="w-4 h-4" /></button><input type="text" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); e.currentTarget.blur(); } }} className="cart-item-qty w-[4.5rem] text-center rounded-lg border border-slate-300 bg-white py-1.5 text-sm font-extrabold text-slate-900 tabular-nums shadow-sm" /><button type="button" onClick={() => onUpdateQty(item.clientItemId, 1)} className="cart-item-stepper w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg bg-slate-200 text-slate-800 flex items-center justify-center shrink-0"><Plus className="w-4 h-4" /></button><input value={item.keterangan || ''} onChange={(e) => onSetKet(item.clientItemId, e.target.value)} placeholder="Keterangan" className="cart-item-note flex-1 min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 placeholder:text-slate-400" /></div>
    {isOutbound && <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className={shortage ? 'font-semibold text-rose-700' : 'text-slate-500'}>
        {hasLiveStock ? `Sisa stok: ${available} ${item.satuan || ''}` : 'Stok live belum terverifikasi'}
        {shortage ? ` · Kurang: ${(requested - available).toFixed(2)} ${item.satuan || ''}` : ''}
      </span>
      {shortage && <button type="button" onClick={() => onMoveToHold?.(item, requested)} disabled={holdBusy}
        className="min-h-9 rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-50">
        {holdBusy ? 'Mencatat HOLD…' : 'Pindahkan ke HOLD'}
      </button>}
    </div>}
  </div>;
});

const PdfReviewRow = memo(function PdfReviewRow({ row, entity, stockCatalog = [], onPick, onIgnore }) {
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const debouncedQ = useDebouncedValue(q, 200);
  const hits = useMemo(() => {
    if (!focused || !debouncedQ.trim()) return [];
    const term = debouncedQ.trim();
    const live = searchLiveStock(stockCatalog, term);
    const stat = searchMaster(entity, term);
    const rawMaterial = entity === 'PT' ? searchMaster('CV', term).filter((h) => String(h?.kode || '').toUpperCase().startsWith('BBPT-')) : [];
    const seen = new Set();
    return [...live, ...stat, ...rawMaterial].filter((h) => { const k = String(h?.kode || h?.kodeBarang || '').trim(); if (!k || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 30);
  }, [debouncedQ, entity, focused, stockCatalog]);
  return <div className="pdf-review-row rounded-xl border border-amber-100 bg-amber-50/50 p-2.5"><div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="pdf-review-title text-[10px] font-bold text-orange-700">TIDAK COCOK MASTER — REVIEW MANUAL · NO {row.reviewNo}</p><p className="text-sm font-semibold text-slate-800">{row.namaPdf}</p><p className="pdf-review-meta text-[11px] text-slate-500">TOTAL {row.qty} · PDF NO {row.pdfNo || '—'}</p></div></div><input value={focused ? q : ''} onFocus={() => { setFocused(true); if (!q) setQ(row.namaPdf || ''); }} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama barang master..." className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900" />{hits.length > 0 && <div className="mt-1 space-y-1">{hits.map((h) => <button key={h.kode} type="button" onClick={() => onPick(row.reviewId, h)} className="w-full text-left rounded-lg bg-white border border-slate-200 px-2 py-1.5 text-xs text-slate-700">{h.kode} · {h.nama}</button>)}</div>}<button type="button" onClick={() => onIgnore(row.reviewId)} className="pdf-review-ignore mt-2 w-full rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs font-semibold text-rose-700">Abaikan baris ini</button></div>;
});

function useDebouncedValue(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const timer = setTimeout(() => setDebounced(value), delay); return () => clearTimeout(timer); }, [value, delay]);
  return debounced;
}

export { CartRow, PdfReviewRow };
