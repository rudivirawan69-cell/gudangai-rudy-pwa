import { useState, useEffect } from 'react';
import { formatNumber, formatCount } from '../utils/formatNumber.js';
import { RefreshCw } from 'lucide-react';
import { getStatusPO, confirmPOStatus } from '../data/api';

function normalizeStatusPO(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const itemsRaw = raw.items || raw.data?.items || raw.list || [];
  const periodStart = raw.periodStart || raw.data?.periodStart || '';
  const periodEnd = raw.periodEnd || raw.data?.periodEnd || '';
  const periodStatus = raw.periodStatus || raw.data?.periodStatus || '';
  const weekKey = raw.weekKey || raw.week || raw.data?.weekKey || raw.data?.week || '';
  const hasItems = Array.isArray(itemsRaw) && itemsRaw.length > 0;
  const ok = raw.success === true || raw.status === 'OK' || raw.status === 'ok' || raw.status === 'APPLIED' || hasItems;
  if (!ok) return { success: false, error: raw.error || raw.message || 'Gagal memuat Status PO' };
  const toQty = (v) => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    const s0 = String(v ?? '').trim();
    if (!s0) return 0;
    const normalized = s0.includes(',') && !s0.includes('.')
      ? s0.replace(',', '.')
      : s0.replace(/\./g, '').replace(',', '.');
    const n = Number(normalized.replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? n : 0;
  };
  const mapItem = (it, idx) => {
    const statusRaw = String(it.status || it.Status || it.statusPO || it.statusPo || '').trim();
    const qtyPO = toQty(
      it.qtyPO ?? it.totalPO ?? it.total ?? it.qty ?? it.quantity ??
      ((toQty(it.poCV) || 0) + (toQty(it.poPT) || 0))
    );
    const qtyDatang = toQty(it.qtyDatang ?? it.datang ?? it.received ?? it.qtyReceived ?? 0);
    const quantityStatus = qtyPO > 0
      ? (qtyDatang >= qtyPO ? 'Selesai' : qtyDatang > 0 ? 'Sebagian' : 'Menunggu')
      : '';
    // Backend quantities are authoritative; the text status is only a fallback when PO qty is absent.
    let status = quantityStatus || statusRaw || 'Menunggu';
    const low = status.toLowerCase();
    if (low.includes('sebagian') || low.includes('progress') || low.includes('partial')) status = 'Sebagian';
    else if (low.includes('selesai') || low === 'datang' || low.includes('complete') || low.includes('received')) status = 'Selesai';
    else if (low.includes('belum') || low.includes('menunggu') || low.includes('pending') || low.includes('waiting')) status = 'Menunggu';
    const nama = String(it.nama || it.Nama || it.name || '').trim();
    return {
      itemNo: it.itemNo || it.no || idx + 1,
      nama: nama || '—',
      size: it.size || '',
      satuan: it.satuan || 'Pack',
      tglRencana: it.tglRencana || it.tglKedatangan || it.tanggalPO || '',
      tglDatangAktual: it.tglDatangAktual || '',
      tglDatangAktualTerakhir: it.tglDatangAktualTerakhir || '',
      tglDatangAktualCV: it.tglDatangAktualCV || '',
      tglDatangAktualPT: it.tglDatangAktualPT || '',
      qtyPO,
      qtyDatang,
      status,
      id: it.id || it.itemId || it.clientItemId || ('po-' + idx),
      poCV: toQty(it.poCV),
      poPT: toQty(it.poPT),
      qtyDatangCV: it.qtyDatangCV != null ? toQty(it.qtyDatangCV) : null,
      qtyDatangPT: it.qtyDatangPT != null ? toQty(it.qtyDatangPT) : null,
      qtyDatangTidakTerpetakan: toQty(it.qtyDatangTidakTerpetakan),
      qtyBelumDatangCV: it.qtyBelumDatangCV != null ? toQty(it.qtyBelumDatangCV) : (it.qtyDatangCV != null ? Math.max(0, toQty(it.poCV) - toQty(it.qtyDatangCV)) : null),
      qtyBelumDatangPT: it.qtyBelumDatangPT != null ? toQty(it.qtyBelumDatangPT) : (it.qtyDatangPT != null ? Math.max(0, toQty(it.poPT) - toQty(it.qtyDatangPT)) : null),
      kode: it.kode || it.kodeBarang || '',
      kodeCV: it.kodeCV || '',
      kodePT: it.kodePT || '',
    };
  };
  let items = (Array.isArray(itemsRaw) ? itemsRaw : []).map(mapItem);
  const summaryRaw = raw.summary || raw.data?.summary || {};
  let menunggu = toQty(summaryRaw.itemMenunggu ?? summaryRaw.menunggu ?? 0);
  let sebagian = toQty(summaryRaw.itemSebagian ?? summaryRaw.sebagian ?? 0);
  let selesai = toQty(summaryRaw.itemSelesai ?? summaryRaw.selesai ?? 0);
  if (items.length && menunggu + sebagian + selesai === 0) {
    for (const it of items) {
      if (it.status === 'Selesai') selesai += 1;
      else if (it.status === 'Sebagian') sebagian += 1;
      else menunggu += 1;
    }
  }
  const previousRaw = raw.previousWeek || raw.previous || raw.lastWeek || raw.data?.previousWeek || null;
  let previousWeek = previousRaw && typeof previousRaw === 'object' ? {
    weekKey: String(previousRaw.weekKey || previousRaw.week || ''),
    noPO: previousRaw.noPO || '',
    periodStart: previousRaw.periodStart || '',
    periodEnd: previousRaw.periodEnd || '',
    periodStatus: previousRaw.periodStatus || 'TERTUNDA',
    readOnly: previousRaw.readOnly !== false,
    items: (Array.isArray(previousRaw.items) ? previousRaw.items : []).map(mapItem),
    summary: previousRaw.summary || null,
  } : null;
  // Bila PO pada sheet sudah melewati Minggu penutup tetapi rollover otomatis belum berjalan,
  // tampilkan sebagai arsip tertunda, bukan sebagai PO aktif minggu ini.
  if (periodStatus === 'TERTUNDA' && items.length) {
    previousWeek = {
      weekKey: String(weekKey || ''),
      noPO: raw.noPO || '',
      periodStart,
      periodEnd,
      periodStatus: 'TERTUNDA',
      readOnly: true,
      items: items,
      summary: {
        totalItem: items.length,
        itemMenunggu: menunggu,
        itemSebagian: sebagian,
        itemSelesai: selesai,
      },
    };
    items = [];
    menunggu = 0;
    sebagian = 0;
    selesai = 0;
  }
  if (previousWeek && previousWeek.items.length) {
    const previousSummary = previousWeek.items.reduce((acc, it) => {
      if (it.status === 'Selesai') acc.itemSelesai += 1;
      else if (it.status === 'Sebagian') acc.itemSebagian += 1;
      else acc.itemMenunggu += 1;
      acc.totalPOQty += Math.max(0, Number(it.qtyPO) || 0);
      acc.totalKonfirmasiQty += Math.max(0, Number(it.qtyDatang) || 0);
      return acc;
    }, { itemMenunggu: 0, itemSebagian: 0, itemSelesai: 0, totalPOQty: 0, totalKonfirmasiQty: 0 });
    const previousSisaQty = Math.max(0, previousSummary.totalPOQty - previousSummary.totalKonfirmasiQty);
    previousWeek.summary = {
      ...previousSummary,
      totalItem: previousWeek.items.length,
      totalQty: previousSummary.totalPOQty,
      datang: previousSummary.totalKonfirmasiQty,
      belumDatang: previousSisaQty,
      totalSisaQty: previousSisaQty,
    };
  } else if (previousWeek && !previousWeek.items.length) {
    previousWeek = null;
  }
  if (items.length && menunggu + sebagian + selesai === 0) {
    menunggu = 0; sebagian = 0; selesai = 0;
    for (const it of items) {
      if (it.status === 'Selesai') selesai += 1;
      else if (it.status === 'Sebagian') sebagian += 1;
      else menunggu += 1;
    }
  }
  const currentSummary = items.reduce((acc, it) => {
    if (it.status === 'Selesai') acc.itemSelesai += 1;
    else if (it.status === 'Sebagian') acc.itemSebagian += 1;
    else acc.itemMenunggu += 1;
    acc.totalQty += Math.max(0, Number(it.qtyPO) || 0);
    acc.datang += Math.max(0, Number(it.qtyDatang) || 0);
    return acc;
  }, { itemMenunggu: 0, itemSebagian: 0, itemSelesai: 0, totalQty: 0, datang: 0 });
  return {
    success: true,
    noPO: raw.noPO || raw.data?.noPO || summaryRaw.noPO || '',
    weekKey,
    periodStart,
    periodEnd,
    periodStatus,
    isActivePeriod: raw.isActivePeriod === true || raw.data?.isActivePeriod === true,
    items,
    previousWeek,
    summary: {
      ...summaryRaw,
      totalItem: items.length,
      totalAktif: currentSummary.itemMenunggu + currentSummary.itemSebagian,
      totalKonfirmasi: currentSummary.itemSelesai,
      itemMenunggu: currentSummary.itemMenunggu,
      itemSebagian: currentSummary.itemSebagian,
      itemSelesai: currentSummary.itemSelesai,
      totalQty: currentSummary.totalQty,
      datang: currentSummary.datang,
      belumDatang: Math.max(0, currentSummary.totalQty - currentSummary.datang),
      totalPOQty: currentSummary.totalQty,
      totalKonfirmasiQty: currentSummary.datang,
      totalSisaQty: Math.max(0, currentSummary.totalQty - currentSummary.datang),
    },
  };
}

function StatusTriple({ status }) {
  const value = String(status || 'Menunggu');
  const active = value === 'Selesai' || value.toLowerCase().includes('datang')
    ? 'Datang'
    : value === 'Sebagian'
      ? 'Sebagian'
      : 'Belum';
  return (
    <div className="po-status-inline" aria-label={`Status: ${active}`}>
      {['Belum', 'Sebagian', 'Datang'].map((label) => (
        <span key={label} className={active === label ? 'is-active' : ''}>{label}</span>
      ))}
    </div>
  );
}

function formatPeriodDate(value) {
  const parts = String(value || '').trim().split('-');
  return parts.length === 3 && parts[0].length === 4 && parts[1].length === 2 && parts[2].length === 2
    ? `${parts[2]}-${parts[1]}-${parts[0]}`
    : String(value || '');
}

function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function StatusPOHubPanel({ mode }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmPeriod, setConfirmPeriod] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);
  const [formQty, setFormQty] = useState('');
  const [formTanggal, setFormTanggal] = useState(todayISO());
  const [formEntitas, setFormEntitas] = useState('');

  const load = async () => {
    setLoading(true); setError(''); setMsg('');
    try {
      const raw = await getStatusPO();
      const norm = normalizeStatusPO(raw);
      if (!norm || norm.success === false) {
        setError(norm?.error || 'Belum ada data Status PO. Cek API Secret di Atur.');
        setData(null);
      } else {
        setData(norm);
      }
    } catch (e) {
      setError(e?.message || 'Gagal memuat Status PO');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setConfirmPeriod(null);
    setSelectedItem(null);
    setMsg('');
  }, [mode]);

  const isStatusMode = mode === 'current' || mode === 'previous';
  const isConfirmMode = mode === 'confirm';

  const statusItems = mode === 'previous'
    ? (data?.previousWeek?.items || [])
    : (data?.items || []);
  const statusSummary = mode === 'previous'
    ? (data?.previousWeek?.summary || {})
    : (data?.summary || {});
  const statusTitle = mode === 'current' ? 'Status PO Minggu Ini' : mode === 'previous' ? 'Status PO Minggu Lalu' : 'Konfirmasi PO';

  const periodNoPO = confirmPeriod === 'previous'
    ? (data?.previousWeek?.noPO || '')
    : (data?.noPO || '');
  const getUnfinishedItems = (items) => (items || []).filter((it) => {
    if (it.status === 'Selesai') return false;
    const sisa = Math.max(0, (Number(it.qtyPO) || 0) - (Number(it.qtyDatang) || 0));
    return sisa > 0;
  });
  const unfinishedItems = getUnfinishedItems(confirmPeriod === 'previous' ? data?.previousWeek?.items : data?.items);
  const previousUnfinishedItems = getUnfinishedItems(data?.previousWeek?.items);

  const openItemForm = (it) => {
    const sisa = Math.max(0, (Number(it.qtyPO) || 0) - (Number(it.qtyDatang) || 0));
    const cv = Number(it.poCV) || 0;
    const pt = Number(it.poPT) || 0;
    const hasPerEntityBreakdown = it.qtyBelumDatangCV != null && it.qtyBelumDatangPT != null;
    const singleEntityPO = (cv > 0 && pt <= 0) || (pt > 0 && cv <= 0);
    const entityBreakdownVerified = hasPerEntityBreakdown || singleEntityPO;
    const sisaCV = Math.min(sisa, hasPerEntityBreakdown ? Math.max(0, Number(it.qtyBelumDatangCV) || 0) : (singleEntityPO && cv > 0 ? sisa : 0));
    const sisaPT = Math.min(sisa, hasPerEntityBreakdown ? Math.max(0, Number(it.qtyBelumDatangPT) || 0) : (singleEntityPO && pt > 0 ? sisa : 0));
    let inferred = '';
    if (sisaCV > 0) inferred = 'CV';
    else if (sisaPT > 0) inferred = 'PT';
    else if (cv > 0) inferred = 'CV';
    else inferred = 'PT';
    setSelectedItem({ ...it, sisa, sisaCV, sisaPT, cv, pt, entityBreakdownVerified, needEntityPick: cv > 0 && pt > 0 });
    setFormQty(String(inferred === 'CV' ? sisaCV : sisaPT));
    setFormTanggal(todayISO());
    setFormEntitas(inferred);
    setMsg('');
  };

  const handleKirim = async () => {
    if (!selectedItem) return;
    if (!selectedItem.entityBreakdownVerified) {
      setMsg('Rincian kedatangan CV/PT belum diverifikasi oleh backend. Konfirmasi ditahan agar Qty tidak salah entitas.');
      return;
    }
    const qty = Number(formQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setMsg('Qty kedatangan harus lebih dari 0.');
      return;
    }
    const sisaEntitas = formEntitas === 'CV' ? selectedItem.sisaCV : selectedItem.sisaPT;
    if (qty > sisaEntitas) {
      setMsg(`Qty tidak boleh melebihi sisa ${formEntitas} ${sisaEntitas}.`);
      return;
    }
    if (!formEntitas || (formEntitas !== 'CV' && formEntitas !== 'PT')) {
      setMsg('Pilih entitas CV atau PT sebelum kirim.');
      return;
    }
    setSubmitting(true);
    setMsg('Mengirim ke Spreadsheet…');
    try {
      const payload = {
        noPO: periodNoPO || undefined,
        itemNo: selectedItem.itemNo,
        itemId: selectedItem.id,
        nama: selectedItem.nama,
        qtyDatang: qty,
        qtyDatangBaru: qty,
        qtyPO: Number(selectedItem.qtyPO) || 0,
        tanggal: formTanggal,
        tglMasuk: formTanggal,
        isPreviousWeek: confirmPeriod === 'previous',
        poCV: selectedItem.cv,
        poPT: selectedItem.pt,
        entitas: formEntitas,
      };
      const entityCode = formEntitas === 'CV' ? selectedItem.kodeCV : selectedItem.kodePT;
      if (entityCode || selectedItem.kode) payload.kode = entityCode || selectedItem.kode;

      const res = await confirmPOStatus(payload);
      if (res?.success || res?.status === 'OK' || res?.status === 'APPLIED') {
        setMsg(res?.message || 'Berhasil dikirim ke Spreadsheet utama.');
        setSelectedItem(null);
        await load();
      } else {
        setMsg(res?.error || res?.message || res?.code || 'Gagal kirim ke Spreadsheet.');
      }
    } catch (e) {
      setMsg(e?.message || 'Gagal mengirim konfirmasi');
    } finally {
      setSubmitting(false);
    }
  };

  if (isStatusMode) {
    return (
      <div className="po-status-panel space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-slate-900">{statusTitle}</p>
              {data?.success && (
                <p className="po-operational-context">
                  {[data.noPO ? `No PO: ${data.noPO}` : '', data.periodStart && data.periodEnd ? `${formatPeriodDate(data.periodStart)} s.d. ${formatPeriodDate(data.periodEnd)}` : '', data.periodStatus || ''].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          <button type="button" onClick={load} className="w-9 h-9 rounded-xl border border-slate-200 bg-white flex items-center justify-center shrink-0" aria-label="Muat ulang">
            <RefreshCw className={`w-4 h-4 text-slate-600 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
        {!loading && data?.success && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['Total Item', statusSummary.totalItem ?? statusItems.length],
              ['Menunggu', statusSummary.itemMenunggu ?? 0],
              ['Sebagian', statusSummary.itemSebagian ?? 0],
              ['Selesai', statusSummary.itemSelesai ?? 0],
              ['Total Qty', statusSummary.totalQty ?? 0],
              ['Datang', statusSummary.datang ?? 0],
              ['Belum Datang', statusSummary.belumDatang ?? 0],
            ].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-100 bg-slate-50 px-2 py-2 text-center">
              <p className="text-[10px] font-bold uppercase text-slate-500">{label}</p>
              <p className="text-lg font-extrabold tabular-nums text-slate-800">{['Total Item', 'Menunggu', 'Sebagian', 'Selesai'].includes(label) ? formatCount(value) : formatNumber(value)}</p>
            </div>)}
          </div>
        )}
        {error && <p className="text-[12px] text-amber-700 font-medium">{error}</p>}
        {loading && <div className="space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-14 rounded-xl skeleton" />)}</div>}
        {!loading && !error && statusItems.length === 0 && (
          <p className="text-[12px] text-slate-500 text-center py-6">
            {mode === 'previous' ? 'Belum ada data PO minggu lalu.' : 'Belum ada item PO aktif.'}
          </p>
        )}
        {!loading && statusItems.length > 0 && (
          <div className="space-y-2">
            {statusItems.map((it, idx) => (
              <div key={`${mode}-${it.id || idx}`} className="rounded-xl border border-slate-100 bg-white px-3 py-2.5">
                <p className="text-[13px] font-bold text-slate-800 truncate">
                  <span className="text-slate-400 font-semibold mr-1">#{String(it.itemNo || idx + 1).padStart(2, '0')}</span>
                  {it.nama}
                </p>
                {(() => {
                  const sisa = Math.max(0, (Number(it.qtyPO) || 0) - (Number(it.qtyDatang) || 0));
                  return (
                    <>
                      <p className="po-operational-context">Qty PO: {formatNumber(it.qtyPO)} · Sudah datang: {formatNumber(it.qtyDatang)} · Sisa: {formatNumber(sisa)}</p>
                      {(it.poCV > 0 || it.poPT > 0) && (
                        <p className="po-operational-context">{it.qtyDatangCV != null && it.qtyDatangPT != null ? `CV: ${formatNumber(it.qtyDatangCV)}/${formatNumber(it.poCV)} · PT: ${formatNumber(it.qtyDatangPT)}/${formatNumber(it.poPT)}${it.qtyDatangTidakTerpetakan > 0 ? ` · Tidak terpetakan: ${formatNumber(it.qtyDatangTidakTerpetakan)}` : ''}` : 'Rincian kedatangan CV/PT belum diverifikasi backend.'}</p>
                      )}
                      {it.tglRencana && <p className="po-operational-context">Rencana datang: {formatPeriodDate(it.tglRencana)}</p>}
                      {it.tglDatangAktual && <p className="po-operational-context">Aktual datang: {formatPeriodDate(it.tglDatangAktual)}{it.tglDatangAktualTerakhir && it.tglDatangAktualTerakhir !== it.tglDatangAktual ? ` – ${formatPeriodDate(it.tglDatangAktualTerakhir)}` : ''}</p>}
                      {(it.tglDatangAktualCV || it.tglDatangAktualPT) && <p className="po-operational-context">Aktual CV: {it.tglDatangAktualCV ? formatPeriodDate(it.tglDatangAktualCV) : '—'} · PT: {it.tglDatangAktualPT ? formatPeriodDate(it.tglDatangAktualPT) : '—'}</p>}
                    </>
                  );
                })()}
                <StatusTriple status={it.status} />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (isConfirmMode) {
    if (!confirmPeriod) {
      return (
        <div className="po-status-panel space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-slate-900">Konfirmasi PO</p>
              </div>
            <button type="button" onClick={load} className="w-9 h-9 rounded-xl border border-slate-200 bg-white flex items-center justify-center shrink-0" aria-label="Muat ulang">
              <RefreshCw className={`w-4 h-4 text-slate-600 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
          {error && <p className="text-[12px] text-amber-700 font-medium">{error}</p>}
          {loading ? (
            <div className="space-y-2">{[1, 2].map((i) => <div key={i} className="h-16 rounded-xl skeleton" />)}</div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              <button type="button" onClick={() => { setConfirmPeriod('current'); setSelectedItem(null); setMsg(''); }} className="rounded-2xl border-2 border-cyan-200 bg-cyan-50 px-4 py-4 text-left active:scale-[0.99]">
                <p className="text-sm font-extrabold text-cyan-900">Konfirmasi PO Minggu Ini</p>
                <p className="po-operational-context">Belum selesai: {unfinishedItems.length} item</p>
              </button>
              <div className="rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-4 text-left opacity-80">
                <p className="text-sm font-extrabold text-slate-700">Arsip PO Minggu Lalu</p>
                <p className="po-operational-context">Belum selesai: {previousUnfinishedItems.length} item · Arsip</p>
              </div>
            </div>
          )}
        </div>
      );
    }

    if (selectedItem) {
      return (
        <div className="po-status-panel space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-slate-900">Edit kedatangan</p>
              </div>
            <button type="button" onClick={() => { setSelectedItem(null); setMsg(''); }} className="text-[10px] font-bold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600">Kembali</button>
          </div>
          <div className="po-selected-item">
            <p className="text-sm font-extrabold text-slate-900">{selectedItem.nama}</p>
            <p className="po-operational-context">Qty PO: {formatNumber(selectedItem.qtyPO)} · Sudah datang: {formatNumber(selectedItem.qtyDatang)} · Sisa: {formatNumber(selectedItem.sisa)}</p>
            </div>
          <label className="block text-xs font-bold text-slate-700">Tanggal kedatangan
            <input type="date" value={formTanggal} onChange={(e) => setFormTanggal(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-900" />
          </label>
          <label className="block text-xs font-bold text-slate-700">Qty kedatangan (boleh diedit)
            <input type="number" min="1" max={formEntitas === 'CV' ? selectedItem.sisaCV : selectedItem.sisaPT} step="any" value={formQty} onChange={(e) => setFormQty(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-900" />
          </label>
          <div className="po-entity-choice space-y-2">
            <p className="text-xs font-extrabold text-slate-900">Entitas</p>
            <div className="grid grid-cols-2 gap-2">
              {['CV', 'PT'].map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => { setFormEntitas(e); setFormQty(String(e === 'CV' ? selectedItem.sisaCV : selectedItem.sisaPT)); setMsg(''); }}
                  className={`rounded-xl border-2 px-3 py-3 text-sm font-extrabold ${formEntitas === e ? 'border-cyan-500 bg-cyan-100 text-cyan-900' : 'border-slate-200 bg-white text-slate-700'}`}
                >
                  {e}
                  {e === 'CV' && selectedItem.cv > 0 ? ` · sisa ${selectedItem.sisaCV}/${selectedItem.cv}` : ''}
                  {e === 'PT' && selectedItem.pt > 0 ? ` · sisa ${selectedItem.sisaPT}/${selectedItem.pt}` : ''}
                </button>
              ))}
            </div>
            {!formEntitas && (
              <p className="text-[11px] font-bold text-red-600">Ketuk CV atau PT sebelum Kirim.</p>
            )}
          </div>
          {msg && <p className="text-[11px] font-semibold text-center text-cyan-700">{msg}</p>}
          {!selectedItem.entityBreakdownVerified && <p className="text-[11px] font-bold text-amber-700">Rincian kedatangan CV/PT belum tersedia dari backend. Konfirmasi ditahan sementara.</p>}
          <button type="button" disabled={submitting || !formEntitas || !selectedItem.entityBreakdownVerified} onClick={handleKirim} className="w-full rounded-xl bg-emerald-700 px-3 py-3.5 text-sm font-extrabold text-white disabled:opacity-50 shadow-md">
            {submitting ? 'Mengirim…' : 'Kirim ke Spreadsheet utama'}
          </button>
        </div>
      );
    }

    return (
      <div className="po-status-panel space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-slate-900">
              {confirmPeriod === 'previous' ? 'Konfirmasi PO Minggu Lalu' : 'Konfirmasi PO Minggu Ini'}
            </p>
            </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button type="button" onClick={() => { setConfirmPeriod(null); setSelectedItem(null); setMsg(''); }} className="text-[10px] font-bold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600">Ganti periode</button>
            <button type="button" onClick={load} className="w-9 h-9 rounded-xl border border-slate-200 bg-white flex items-center justify-center" aria-label="Muat ulang">
              <RefreshCw className={`w-4 h-4 text-slate-600 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
        {msg && <p className="text-[11px] font-semibold text-center text-cyan-700">{msg}</p>}
        {error && <p className="text-[12px] text-amber-700 font-medium">{error}</p>}
        {loading && <div className="space-y-2">{[1, 2, 3].map((i) => <div key={i} className="h-14 rounded-xl skeleton" />)}</div>}
        {!loading && unfinishedItems.length === 0 && (
          <p className="text-[12px] text-slate-500 text-center py-8">Semua item periode ini sudah datang. Tidak ada yang perlu dikonfirmasi.</p>
        )}
        {!loading && unfinishedItems.length > 0 && (
          <div className="space-y-2">
            {unfinishedItems.map((it, idx) => {
              return (
                <button key={`u-${it.id || idx}`} type="button" onClick={() => openItemForm(it)} className="w-full text-left rounded-xl border border-slate-200 bg-white px-3 py-3 active:bg-slate-50">
                  <p className="text-[13px] font-bold text-slate-800">
                    <span className="text-slate-400 font-semibold mr-1">#{String(it.itemNo || idx + 1).padStart(2, '0')}</span>
                    {it.nama}
                  </p>
                  {(() => {
                    const sisa = Math.max(0, (Number(it.qtyPO) || 0) - (Number(it.qtyDatang) || 0));
                    return <p className="po-operational-context">Sisa {formatNumber(sisa)} · PO {formatNumber(it.qtyPO)} · Datang {formatNumber(it.qtyDatang)}</p>;
                  })()}
                  <StatusTriple status={it.status} />
                  </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return null;
}

export { StatusPOHubPanel, normalizeStatusPO };
