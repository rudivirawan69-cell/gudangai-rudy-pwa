import React from 'react';
import { dateKeyInWib, shiftDateKey, todayWibKey, weekdayWibShort } from '../utils/wibDate';
import { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import { useStock } from '../hooks/useStock';
import {
  getPendingQueue, getStatusPO, getDashboardData, getCachedDashboardData, getDashboardDataSignature,
  confirmPOStatus, getLocalHistory, getApiUrl,
  getPendingHomeSuccessReceipt, acknowledgeHomeSuccessReceipt,
} from '../data/api';
import { readStoredSession } from '../data/supabaseAuth';
import { classifyStockLevel } from '../data/stockStatus';
import { formatStockComparisonValue } from './dashboardHelpersA';
import { TriangleStatusStage } from '../components/TriangleStatusStage';
import OperationalConnectionManager from '../components/OperationalConnectionManager';
import {
  AlertTriangle, RefreshCw, FileText, Package, Users, Boxes, ShieldAlert, CheckCircle2, AlertCircle, X,
  CalendarDays, CalendarClock, ClipboardCheck, FilePlus2, Mail, Clock3, Layers3, ArrowUpRight,
  ChevronDown, Bot, Sparkles, Network,
} from 'lucide-react';

function classifyItem(it) {
  return classifyStockLevel(it.stok ?? it.stockAkhir ?? 0);
}

function formatSpreadsheetTimestamp(value) {
  if (value === undefined || value === null || value === '') return 'Belum dikirim oleh API spreadsheet';
  let milliseconds;
  if (value instanceof Date) milliseconds = value.getTime();
  else if (typeof value === 'number') {
    if (value >= 1e12) milliseconds = value;
    else if (value >= 1e9) milliseconds = value * 1000;
    else return String(value);
  } else {
    milliseconds = Date.parse(String(value));
  }
  if (!Number.isFinite(milliseconds)) return String(value);
  try {
    return `${new Intl.DateTimeFormat('id-ID', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Jakarta',
    }).format(new Date(milliseconds))} WIB`;
  } catch (_) {
    return new Date(milliseconds).toLocaleString('id-ID');
  }
}

function RingChart({ pct, color = '#ef4444', size = 52, stroke = 6 }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const dash = Math.max(0, Math.min(100, pct)) / 100 * c;
  return (
    <svg width={size} height={size} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#f1f5f9" strokeWidth={stroke} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none"
        stroke={color} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={`${dash} ${c - dash}`}
      />
    </svg>
  );
}

function DonutPO({ complete, progress, pending, size = 140 }) {
  const rawTotal = complete + progress + pending;
  const total = Math.max(1, rawTotal);
  const cPct = (complete / total) * 100;
  const pPct = (progress / total) * 100;
  const nPct = (pending / total) * 100;
  const center = rawTotal > 0 ? Math.round((complete + progress * 0.5) / total * 100) : 0;
  const r = 52;
  const circ = 2 * Math.PI * r;
  const seg = (pct) => (pct / 100) * circ;
  let offset = 0;
  const parts = [
    { pct: cPct, color: 'var(--po-datang, #0f9f9a)' },
    { pct: pPct, color: 'var(--po-sebagian, #f0a23a)' },
    { pct: nPct, color: 'var(--po-belum, #94a3b8)' },
  ];
  return (
    <div className="status-po-donut-root">
      <div className="flex items-center justify-center gap-4 mb-3 text-[10px] font-bold status-po-legend">
        <span className="text-teal-700"><i className="inline-block w-2 h-2 rounded-full bg-teal-600 mr-1" />Datang</span>
        <span className="text-amber-700"><i className="inline-block w-2 h-2 rounded-full bg-amber-500 mr-1" />Sebagian</span>
        <span className="text-slate-500"><i className="inline-block w-2 h-2 rounded-full bg-slate-400 mr-1" />Belum</span>
      </div>
      <div className="relative mx-auto" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" viewBox="0 0 140 140">
          <circle cx="70" cy="70" r={r} fill="none" stroke="var(--border, #e8eff0)" strokeWidth="18" />
          {rawTotal > 0 && parts.map((p, i) => {
            const len = seg(p.pct);
            const el = (
              <circle
                key={i}
                cx="70" cy="70" r={r} fill="none"
                stroke={p.color} strokeWidth="18" strokeLinecap="butt"
                strokeDasharray={`${len} ${circ - len}`}
                strokeDashoffset={-offset}
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center status-po-donut-center">
          <p className="text-3xl font-extrabold tabular-nums leading-none" style={{ color: 'var(--text-main)' }}>{rawTotal > 0 ? center : '—'}</p>
          <p className="text-[11px] font-semibold mt-1" style={{ color: 'var(--text-muted)' }}>{rawTotal > 0 ? 'Progress' : 'Belum ada PO'}</p>
        </div>
      </div>
      {rawTotal === 0 && (
        <p className="text-center text-[10px] mt-2" style={{ color: 'var(--text-muted)' }}>Belum ada data PO aktif pada sumber Status PO.</p>
      )}
    </div>
  );
}

function ArrivalQuantityDonut({ items = [] }) {
  const totals = items.reduce((acc, item) => {
    const ordered = Math.max(0, Number(item.qtyPO) || 0);
    const arrived = Math.min(ordered, Math.max(0, Number(item.qtyDatang) || 0));
    acc.ordered += ordered;
    acc.arrived += arrived;
    return acc;
  }, { ordered: 0, arrived: 0 });
  const remaining = Math.max(0, totals.ordered - totals.arrived);
  const pct = totals.ordered > 0 ? Math.round((totals.arrived / totals.ordered) * 100) : 0;
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const arrivedLength = totals.ordered > 0 ? (totals.arrived / totals.ordered) * circumference : 0;
  return (
    <section
      className="rounded-2xl border p-3 po-hub-card status-po-card"
      aria-label="Grafik kuantitas kedatangan barang PO"
      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border)', color: 'var(--text-main)' }}
    >
      <p className="text-xs font-extrabold text-center" style={{ color: 'var(--text-main)' }}>Realisasi kedatangan barang</p>
      <div className="relative mx-auto mt-2 h-36 w-36">
        <svg viewBox="0 0 120 120" className="-rotate-90" role="img" aria-label={`Barang datang ${totals.arrived} dari ${totals.ordered} unit`}>
          <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--border, #dbeafe)" strokeWidth="13" />
          {totals.ordered > 0 && <circle cx="60" cy="60" r={radius} fill="none" stroke="var(--accent, #06b6d4)" strokeWidth="13" strokeLinecap="round" strokeDasharray={`${arrivedLength} ${circumference-arrivedLength}`} />}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center status-po-donut-center">
          <strong className="text-3xl font-black tabular-nums" style={{ color: 'var(--text-main)' }}>{totals.ordered > 0 ? pct + '%' : '—'}</strong>
          <span className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>sudah datang</span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl px-3 py-2 text-center" style={{ background: 'var(--status-safe-bg)', color: 'var(--success)' }}><p className="text-[10px] font-bold">Barang datang</p><p className="text-lg font-black tabular-nums">{totals.arrived.toLocaleString('id-ID')}</p><p className="text-[9px]">unit aktual</p></div>
        <div className="rounded-xl px-3 py-2 text-center" style={{ background: 'var(--status-warn-bg)', color: 'var(--warning)' }}><p className="text-[10px] font-bold">Belum datang</p><p className="text-lg font-black tabular-nums">{remaining.toLocaleString('id-ID')}</p><p className="text-[9px]">unit tersisa</p></div>
      </div>
      {totals.ordered === 0 && <p className="mt-2 text-center text-[10px]" style={{ color: 'var(--text-muted)' }}>Kuantitas PO belum tersedia dari sumber aktif.</p>}
    </section>
  );
}

function DivisionStatus3D({ sourceRows }) {
  const rows = useMemo(() => {
    // Dashboard Live adalah satu-satunya sumber angka total/status per divisi.
    // Jangan membentuk angka pengganti dari daftar stok lokal jika ringkasan gagal.
    const remoteMap = {};
    (Array.isArray(sourceRows) ? sourceRows : []).forEach((r) => {
      const d = String(r.divisi || r.division || 'LAINNYA').trim() || 'LAINNYA';
      remoteMap[d] = {
        divisi: d,
        total: Number(r.total ?? r.totalItem ?? 0) || 0,
        aman: Number(r.aman ?? 0) || 0,
        waspada: Number(r.waspada ?? 0) || 0,
        kritis: Number(r.kritis ?? 0) || 0,
      };
    });
    return Object.values(remoteMap)
      .filter((r) => r.total > 0)
      .sort((a, b) => (b.kritis / b.total) - (a.kritis / a.total) || b.total - a.total);
  }, [sourceRows]);

  if (rows.length === 0) {
    return <p className="text-[12px] text-slate-500 text-center py-4">Ringkasan Dashboard Live tidak tersedia. Angka divisi tidak dihitung dari stok lokal.</p>;
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {rows.map((r) => {
        const kritisPct = r.total ? Math.round((r.kritis / r.total) * 100) : 0;
        const aPct = r.total ? (r.aman / r.total) * 100 : 0;
        const wPct = r.total ? (r.waspada / r.total) * 100 : 0;
        const kPct = r.total ? (r.kritis / r.total) * 100 : 0;
        const ringColor = kritisPct >= 50 ? '#ef4444' : kritisPct >= 25 ? '#f59e0b' : '#10b981';
        return (
          <div key={r.divisi} className="division-status-card rounded-xl border border-slate-100 bg-white/90 px-3 py-3 flex items-center gap-3 min-w-0">
            <div className="relative shrink-0">
              <RingChart pct={kritisPct || 1} color={ringColor} size={44} stroke={5} />
              <span className="absolute inset-0 flex items-center justify-center text-[11px] font-extrabold text-slate-800 tabular-nums">
                {kritisPct}%
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[13px] font-bold text-slate-800 uppercase tracking-wide truncate">{r.divisi}</span>
                <span className="text-[11px] text-slate-400 tabular-nums shrink-0">{r.total} SKU</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
                <div className="h-full bg-emerald-500" style={{ width: `${aPct}%` }} />
                <div className="h-full bg-amber-400" style={{ width: `${wPct}%` }} />
                <div className="h-full bg-red-500" style={{ width: `${kPct}%` }} />
              </div>
              <div className="flex items-center justify-between mt-1">
                <div className="flex items-center gap-2 text-[10px] tabular-nums">
                  <span className="text-emerald-600">● {r.aman}</span>
                  <span className="text-amber-500">● {r.waspada}</span>
                  <span className="text-red-500">● {r.kritis}</span>
                </div>
                <span className="text-[10px] font-semibold text-red-600 tabular-nums">{kritisPct}% kritis</span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function normalizeStatusPO(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const itemsRaw = raw.items || raw.data?.items || raw.list || [];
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
    };
  };

  let items = (Array.isArray(itemsRaw) ? itemsRaw : []).map(mapItem)
    .filter((it) => it.nama && it.nama !== '—');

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
    items: (Array.isArray(previousRaw.items) ? previousRaw.items : []).map(mapItem).filter((it) => it.nama && it.nama !== '—'),
    summary: previousRaw.summary || null,
  } : null;
  if (previousWeek && !previousWeek.items.length) previousWeek = null;

  // Keep Dashboard period handling identical to StatusPOHub: expired PO is archived, never current.
  const periodStatus = raw.periodStatus || raw.data?.periodStatus || '';
  const periodStart = raw.periodStart || raw.data?.periodStart || '';
  const periodEnd = raw.periodEnd || raw.data?.periodEnd || '';
  const weekKey = raw.weekKey || raw.week || raw.data?.weekKey || raw.data?.week || '';
  if (periodStatus === 'TERTUNDA' && items.length) {
    previousWeek = {
      weekKey: String(weekKey || ''),
      noPO: raw.noPO || raw.data?.noPO || '',
      periodStart,
      periodEnd,
      periodStatus: 'TERTUNDA',
      readOnly: true,
      items,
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


  if (Array.isArray(itemsRaw)) {
    const counts = items.reduce((acc, item) => {
      if (item.status === 'Selesai') acc.itemSelesai += 1;
      else if (item.status === 'Sebagian') acc.itemSebagian += 1;
      else acc.itemMenunggu += 1;
      return acc;
    }, { itemMenunggu: 0, itemSebagian: 0, itemSelesai: 0 });
    menunggu = counts.itemMenunggu;
    sebagian = counts.itemSebagian;
    selesai = counts.itemSelesai;
  }
  const currentQty = items.reduce((acc, item) => {
    acc.totalPOQty += Math.max(0, Number(item.qtyPO) || 0);
    acc.totalKonfirmasiQty += Math.max(0, Number(item.qtyDatang) || 0);
    return acc;
  }, { totalPOQty: 0, totalKonfirmasiQty: 0 });
  if (previousWeek) {
    const previousQty = previousWeek.items.reduce((acc, item) => {
      acc.totalPOQty += Math.max(0, Number(item.qtyPO) || 0);
      acc.totalKonfirmasiQty += Math.max(0, Number(item.qtyDatang) || 0);
      return acc;
    }, { totalPOQty: 0, totalKonfirmasiQty: 0 });
    const previousCounts = previousWeek.items.reduce((acc, item) => {
      if (item.status === 'Selesai') acc.itemSelesai += 1;
      else if (item.status === 'Sebagian') acc.itemSebagian += 1;
      else acc.itemMenunggu += 1;
      return acc;
    }, { itemMenunggu: 0, itemSebagian: 0, itemSelesai: 0 });
    previousWeek.summary = {
      ...previousWeek.summary,
      ...previousCounts,
      totalItem: previousWeek.items.length,
      totalQty: previousQty.totalPOQty,
      datang: previousQty.totalKonfirmasiQty,
      belumDatang: Math.max(0, previousQty.totalPOQty - previousQty.totalKonfirmasiQty),
    };
  }
  const finalTotalItem = items.length;
  const totalSisaQty = Math.max(0, currentQty.totalPOQty - currentQty.totalKonfirmasiQty);
  return {
    success: true,
    noPO: raw.noPO || summaryRaw.noPO || '',
    weekKey: raw.weekKey || raw.week || raw.data?.weekKey || '',
    periodStart: raw.periodStart || raw.data?.periodStart || '',
    periodEnd: raw.periodEnd || raw.data?.periodEnd || '',
    periodStatus: raw.periodStatus || raw.data?.periodStatus || '',
    isActivePeriod: raw.isActivePeriod === true || raw.data?.isActivePeriod === true,
    poStartDate: raw.poStartDate || raw.data?.poStartDate || '',
    poEndDate: raw.poEndDate || raw.data?.poEndDate || '',
    tanggalPO: raw.tanggalPO || raw.data?.tanggalPO || '',
    previousWeek,
    items,
    summary: {
      totalItem: finalTotalItem,
      itemMenunggu: menunggu,
      itemSebagian: sebagian,
      itemSelesai: selesai,
      totalAktif: menunggu + sebagian,
      totalKonfirmasi: selesai,
      totalQty: currentQty.totalPOQty,
      datang: currentQty.totalKonfirmasiQty,
      belumDatang: totalSisaQty,
      totalPOQty: currentQty.totalPOQty,
      totalKonfirmasiQty: currentQty.totalKonfirmasiQty,
      totalSisaQty,
    },
  };
}

function getPODataSignature(data) {
  if (!data) return '';
  const canonicalItems = (Array.isArray(data.items) ? data.items : [])
    .map((it) => ({
      id: String(it.id ?? ''),
      itemNo: String(it.itemNo ?? ''),
      nama: String(it.nama ?? ''),
      qtyPO: Number(it.qtyPO) || 0,
      qtyDatang: Number(it.qtyDatang) || 0,
      status: String(it.status ?? ''),
      tglRencana: String(it.tglRencana ?? ''),
    }))
    .sort((a, b) => (a.id || a.itemNo || a.nama).localeCompare(b.id || b.itemNo || b.nama));

  const previous = data.previousWeek
    ? {
        weekKey: String(data.previousWeek.weekKey ?? ''),
        items: (Array.isArray(data.previousWeek.items) ? data.previousWeek.items : [])
          .map((it) => ({
            itemNo: String(it.itemNo ?? ''),
            nama: String(it.nama ?? ''),
            qtyPO: Number(it.qtyPO) || 0,
            qtyDatang: Number(it.qtyDatang) || 0,
            status: String(it.status ?? ''),
          }))
          .sort((a, b) => (a.itemNo + a.nama).localeCompare(b.itemNo + b.nama)),
      }
    : null;

  return JSON.stringify({
    noPO: String(data.noPO ?? ''),
    weekKey: String(data.weekKey ?? ''),
    poStartDate: String(data.poStartDate ?? ''),
    poEndDate: String(data.poEndDate ?? ''),
    summary: data.summary || {},
    items: canonicalItems,
    previousWeek: previous,
  });
}


async function fetchDashboardTransactionHistory(days = 7) {
  const apiUrl = getApiUrl();
  if (!apiUrl) throw new Error('URL API belum diatur');
  const session = readStoredSession();
  const sheetNames = ['Barang masuk', 'Barang keluar', 'Barang Rusak'];
  const endKey = todayWibKey();
  const dayCount = Math.max(1, Math.min(31, Number(days) || 7));
  const startKey = shiftDateKey(endKey, -(dayCount - 1));
  const dateKeyOf = dateKeyInWib;

  const readSheet = async (sheetName) => {
    const query = new URLSearchParams({ action: 'getTransactionHistory', sheet: sheetName, limit: '500' });
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    let response;
    try {
      response = await fetch(apiUrl + '?' + query.toString(), {
        method: 'GET', cache: 'no-store', redirect: 'follow', signal: controller.signal,
        headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
      });
    } finally {
      clearTimeout(timeoutId);
    }
    if (!response.ok) throw new Error('HTTP ' + response.status + ' saat membaca ' + sheetName);
    const text = await response.text();
    let payload;
    try { payload = JSON.parse(text); } catch (_) { throw new Error('Respons bukan JSON untuk ' + sheetName); }
    if (!payload || payload.success === false || payload.code === 'UNAUTHORIZED') {
      throw new Error(payload?.error || 'Gagal membaca ' + sheetName);
    }
    const raw = payload.items || payload.history || payload.transactions ||
      payload.data?.items || payload.data?.history || payload.data?.transactions || payload.rows || payload.data || [];
    if (!Array.isArray(raw)) return [];
    return raw.map((entry) => {
      const dateKey = dateKeyOf(entry?.tanggal ?? entry?.date ?? entry?.at ?? entry?.timestamp ?? entry?.time ?? entry?.createdAt ?? entry?.created_at);
      const qty = Math.abs(Number(entry?.qty ?? entry?.quantity ?? entry?.jumlah ?? 0) || 0);
      return {
        ...entry,
        at: dateKey,
        timestamp: dateKey,
        tanggal: dateKey,
        type: sheetName,
        sheet: sheetName,
        qty,
        items: [{ qty, kode: entry?.kode || entry?.kodeBarang || '', nama: entry?.nama || entry?.name || '' }],
        _dateKey: dateKey,
      };
    }).filter((entry) => entry._dateKey && entry._dateKey >= startKey && entry._dateKey <= endKey);
  };

  const results = await Promise.allSettled(sheetNames.map(readSheet));
  const successful = results.filter((result) => result.status === 'fulfilled');
  if (successful.length !== sheetNames.length) {
    const failed = results.find((result) => result.status === 'rejected');
    throw new Error(failed?.reason?.message || 'Riwayat transaksi dari salah satu sheet tidak lengkap');
  }

  const grouped = new Map();
  const singles = [];
  successful.forEach((result) => {
    const sheetName = sheetNames[results.indexOf(result)];
    (result.value || []).forEach((entry) => {
      const transactionId = String(entry?.transactionId ?? entry?.transaction_id ?? '').trim();
      if (!transactionId) {
        const { _dateKey, ...clean } = entry;
        singles.push(clean);
        return;
      }
      const key = sheetName + '|' + entry._dateKey + '|' + transactionId;
      const existing = grouped.get(key);
      const item = (entry.items || [])[0];
      if (existing) {
        existing.qty += entry.qty;
        existing.items.push(item);
      } else {
        const { _dateKey, ...clean } = entry;
        grouped.set(key, { ...clean, id: key, transactionId, qty: entry.qty, items: item ? [item] : [] });
      }
    });
  });
  return [...grouped.values(), ...singles].sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

function Movement7Days({ history }) {
  const days = useMemo(() => {
    const todayKey = todayWibKey();
    const out = [];
    for (let i = 6; i >= 0; i -= 1) {
      const key = shiftDateKey(todayKey, -i);
      let masuk = 0; let keluar = 0;
      (history || []).forEach((entry) => {
        const rawAt = entry?.at ?? entry?.timestamp ?? entry?.time ?? entry?.createdAt ?? entry?.created_at ?? '';
        if (!rawAt) return;
        const entryKey = dateKeyInWib(rawAt);
        if (!entryKey || entryKey !== key) return;
        const qty = (entry.items || []).reduce((sum, it) => sum + (Number(it.qty) || 0), 0) || (Number(entry.qty) || 0);
        const type = String(entry.type || '').toLowerCase();
        if (type.includes('masuk')) masuk += qty;
        else if (type.includes('keluar')) keluar += qty;
      });
      out.push({
        label: weekdayWibShort(key),
        masuk,
        keluar,
      });
    }
    return out;
  }, [history]);

  return (
    <div className="dashboard-chart-wrap">
      <div className="flex items-center justify-between mb-2.5">
        <div>
          <p className="text-sm font-extrabold text-slate-900">Analisis</p>

        </div>
        <span className="text-[10px] font-bold text-cyan-700 bg-cyan-50 border border-cyan-100 rounded-full px-2 py-1">7 HARI</span>
      </div>
      <div className="relative h-36 rounded-xl bg-slate-50/80 border border-slate-100 px-2 pt-3 pb-1 overflow-hidden">
        <div className="absolute inset-x-2 top-8 border-t border-slate-200/80" />
        <div className="absolute inset-x-2 top-16 border-t border-slate-200/80" />
        <div className="absolute inset-x-2 top-24 border-t border-slate-200/80" />
        <div className="relative h-full flex items-end gap-1.5">
          {days.map((d) => {
            const max = Math.max(1, ...days.flatMap((x) => [x.masuk, x.keluar]));
            const hIn = Math.max(3, (d.masuk / max) * 92);
            const hOut = Math.max(3, (d.keluar / max) * 92);
            return (
              <div key={d.label} className="flex-1 h-full flex flex-col justify-end items-center gap-1">
                <div className="w-full flex items-end justify-center gap-0.5 h-24">
                  <div className="w-2.5 max-w-[38%] rounded-t-md bg-cyan-500/85" style={{ height: hIn, backgroundColor: '#06b6d4' }} title={`Masuk ${d.masuk}`} />
                  <div className="w-2.5 max-w-[38%] rounded-t-md bg-orange-400/90" style={{ height: hOut }} title={`Keluar ${d.keluar}`} />
                </div>
                <span className="text-[9px] font-semibold text-slate-500 uppercase">{d.label}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex items-center justify-center gap-4 mt-2">
        <span className="text-[10px] font-semibold text-cyan-700"><i className="inline-block w-2 h-2 rounded-sm bg-cyan-500 mr-1" />Masuk</span>
        <span className="text-[10px] font-semibold text-orange-600"><i className="inline-block w-2 h-2 rounded-sm bg-orange-400 mr-1" />Keluar</span>
      </div>
    </div>
  );
}

export function StockComparison({ cv, pt }) {
  const cvValue = Math.max(0, Number(cv?.unit) || 0);
  const ptValue = Math.max(0, Number(pt?.unit) || 0);
  const total = Math.max(1, cvValue + ptValue);
  const cvPct = Math.round((cvValue / total) * 100);
  const ptPct = 100 - cvPct;
  const entities = [
    { id: 'cv', label: 'CV', value: cvValue, pct: cvPct, color: 'var(--dashboard-cv-color)', textColor: 'var(--dashboard-cv-text)' },
    { id: 'pt', label: 'PT', value: ptValue, pct: ptPct, color: 'var(--dashboard-pt-color)', textColor: 'var(--dashboard-pt-text)' },
  ];
  return (
    <section className="dashboard-stock-comparison" data-testid="stock-comparison" aria-label="Komposisi stok CV dan PT">
      <div className="dashboard-stock-comparison-grid">
        {entities.map((entity) => (
          <div
            key={entity.id}
            className={`dashboard-stock-entity dashboard-stock-entity-${entity.id}`}
            data-testid={`stock-entity-${entity.id}`}
            style={{ background: 'transparent', backgroundColor: 'transparent', border: 0, borderRadius: 0, boxShadow: 'none', padding: 0 }}
          >
            <div
              className="dashboard-stock-donut"
              role="img"
              aria-label={`Stok ${entity.label} ${entity.pct} persen`}
              style={{ '--stock-share': `${entity.pct}%`, '--stock-color': entity.color }}
            >
              <div className="dashboard-stock-donut-center">
                <span className="text-[clamp(14px,4vw,21px)] font-extrabold tabular-nums" style={{ color: entity.textColor }}>{entity.pct}%</span>
              </div>
            </div>
            <p className="mt-2 text-xs font-extrabold text-slate-800">{entity.label}</p>
            <p className="mt-0.5 text-[10px] font-semibold text-slate-500 tabular-nums">{formatStockComparisonValue(entity.value)} unit</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function DashboardTotals({ totalItem, loading }) {
  const parsedTotal = Number(totalItem);
  const itemCount = totalItem == null ? null : (Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : null);
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="dashboard-total-card border-cyan-100">
        <div className="flex items-start justify-between gap-2"><span className="dashboard-icon-badge dashboard-icon-cyan"><Package className="w-4 h-4" /></span></div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-cyan-700 mt-2">Total Item</p>
        <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1" aria-live="polite">{itemCount == null ? (loading ? 'Memuat…' : '—') : itemCount.toLocaleString('id-ID')}</p>
        
      </div>
      <div className="dashboard-total-card border-orange-100">
        <div className="flex items-start justify-between gap-2"><span className="dashboard-icon-badge dashboard-icon-orange"><Users className="w-4 h-4" /></span></div>
        <p className="text-[10px] font-bold uppercase tracking-wider text-orange-700 mt-2">Total Outlet</p>
        <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">45</p>

      </div>
    </div>
  );
}

function DashboardStatusSummary({ data, loading }) {
  const values = [
    { key: 'aman', label: 'Aman' },
    { key: 'waspada', label: 'Waspada' },
    { key: 'kritis', label: 'Kritis' },
  ];
  const hasSummary = Boolean(data && data.success !== false);
  return (
    <>
    <section className="grid grid-cols-3 gap-2" aria-label="Status total dari Dashboard Live">
      {values.map((item) => {
        const raw = data?.status?.[item.key] ?? data?.[item.key];
        const count = raw == null || !Number.isFinite(Number(raw)) ? null : Number(raw);
        return (
          <div key={item.key} className={`dashboard-status-tile dashboard-total-centered dashboard-status-${item.key}`}>
            <p className="text-[9px] font-extrabold uppercase tracking-wide">{item.label}</p>
            <p className="mt-1 text-xl font-extrabold tabular-nums" aria-live="polite">{hasSummary && count != null ? count.toLocaleString('id-ID') : loading ? 'Memuat…' : '—'}</p>

          </div>
        );
      })}
    </section>
      {!hasSummary && (
        <p className="mt-2 px-1 text-[11px] leading-relaxed text-slate-500" role="status" aria-live="polite">
          {loading ? 'Memuat ringkasan resmi Dashboard Live…' : 'Menunggu respons resmi Dashboard Live. Angka stok lokal tidak digunakan sebagai pengganti ringkasan ini.'}
        </p>
      )}
    </>
  );
}

function formatPOPeriod(startValue, endValue, weekKey) {
  const format = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const date = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : new Date(raw);
    if (Number.isNaN(date.getTime())) return raw;
    return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(date);
  };
  const start = format(startValue);
  const end = format(endValue);
  if (start && end) return start === end ? start : `${start} – ${end}`;
  if (start || end) return start || end;
  return String(weekKey || 'Periode tidak tersedia');
}

function POQuickActions({ onNavigate, currentCount = 0 }) {
  const actions = [
    { id: 'active', title: 'PO Aktif', detail: `${currentCount} PO Aktif`, Icon: ClipboardCheck, action: () => onNavigate?.('po') },
    { id: 'current', title: 'Status PO', detail: 'Minggu ini', Icon: CalendarDays, action: () => onNavigate?.('po', { hub: 'current' }) },
  ];
  return (
    <div className="po-shortcuts-grid" aria-label="Akses cepat PO">
      {actions.map(({ id, title, detail, Icon, action }) => (
        <button key={id} type="button" onClick={action} className="po-shortcut dashboard-3d-card">
          <span className={`po-shortcut-icon po-shortcut-icon-${id}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
          <span className="po-shortcut-copy"><span className="po-shortcut-title">{title}</span><span className="po-shortcut-count">{detail}</span></span>
          <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

function StatusPOCard({ data, loading, error, onRefresh, onConfirm, confirmingId, onNavigate }) {
  const [arrivalItem, setArrivalItem] = useState(null);
  const [arrivalQty, setArrivalQty] = useState('');
  const [arrivalError, setArrivalError] = useState('');
  const [arrivalSaving, setArrivalSaving] = useState(false);
  const [arrivalTargetNoPO, setArrivalTargetNoPO] = useState('');
  const [activePOView, setActivePOView] = useState('current');
  const sourceItems = Array.isArray(data?.items) ? data.items : [];
  const previousSnapshot = data?.previousWeek || data?.previous || data?.lastWeek || null;
  const previousItemsSnapshot = Array.isArray(previousSnapshot?.items) ? previousSnapshot.items : [];

  const openArrivalCart = (item, targetNoPO = data?.noPO) => {
    setArrivalItem(item);
    setArrivalQty('');
    setArrivalError('');
    setArrivalTargetNoPO(String(targetNoPO || ''));
    const cvQty = Number(item?.poCV) || 0;
    const ptQty = Number(item?.poPT) || 0;
  };

  const closeArrivalCart = () => {
    if (arrivalSaving) return;
    setArrivalItem(null);
    setArrivalQty('');
    setArrivalError('');
    setArrivalTargetNoPO('');
  };

  const submitArrivalCart = async () => {
    if (!arrivalItem) return;
    const hasCV = (Number(arrivalItem.poCV) || 0) > 0;
    const hasPT = (Number(arrivalItem.poPT) || 0) > 0;
    if (hasCV && hasPT) {
      setArrivalError('Item ini memiliki PO CV dan PT sekaligus. Konfirmasi ditangguhkan sementara hingga backend menyediakan sisa kuantitas per entitas, agar pencatatan stok tidak keliru.');
      return;
    }
    const qty = Number(arrivalQty);
    const qtyPO = Number(arrivalItem.qtyPO) || 0;
    const alreadyArrived = Math.max(0, Number(arrivalItem.qtyDatang) || 0);
    const remaining = Math.max(0, qtyPO - alreadyArrived);
    if (!arrivalQty.trim() || !Number.isFinite(qty) || qty <= 0) {
      setArrivalError('Isi Qty kedatangan kali ini lebih dari 0.');
      return;
    }
    if (qtyPO <= 0) {
      setArrivalError('Qty PO tidak valid.');
      return;
    }
    if (qty > remaining) {
      setArrivalError(`Qty kedatangan kali ini maksimal ${remaining} (sisa PO).`);
      return;
    }
    setArrivalSaving(true);
    setArrivalError('');
    try {
      const projectedTotal = alreadyArrived + qty;
      const status = projectedTotal >= qtyPO ? 'Selesai' : 'Sebagian';
      const selectedEntity = hasPT ? 'PT' : 'CV';
      const selectedCode = selectedEntity === 'PT' ? arrivalItem.kodePT : arrivalItem.kodeCV;
      const ok = await onConfirm?.(arrivalItem, status, qty, arrivalTargetNoPO, selectedEntity, selectedCode);
      if (ok) {
        setArrivalItem(null);
        setArrivalQty('');
        setArrivalError('');
        setArrivalTargetNoPO('');
      } else setArrivalError('Gagal menyimpan kedatangan. Periksa koneksi/API.');
    } catch (err) {
      setArrivalError(err?.message || 'Gagal menyimpan kedatangan.');
    } finally {
      setArrivalSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <section className="dashboard-po-summary rounded-2xl bg-white border border-slate-100 shadow-sm p-4" aria-label="Status PO Aktif">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-9 h-9 rounded-full bg-violet-100 flex items-center justify-center">
            <FileText className="w-4 h-4 text-violet-600" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-800">Status PO Aktif</h3>
            <p className="text-[10px] text-slate-400">Memuat…</p>
          </div>
        </div>
        <div className="h-28 rounded-xl bg-slate-50 animate-pulse" />
        </section>
        <POQuickActions onNavigate={onNavigate} onSelect={setActivePOView} activeView={activePOView} />
      </div>
    );
  }

  if (error || !data?.success) {
    return (
      <div className="space-y-4">
        <section className="dashboard-po-summary rounded-2xl bg-white border border-slate-100 shadow-sm p-4" aria-label="Status PO Aktif">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-full bg-violet-100 flex items-center justify-center">
              <FileText className="w-4 h-4 text-violet-600" />
            </div>
            <h3 className="text-sm font-bold text-slate-800">Status PO Aktif</h3>
          </div>
          <button type="button" onClick={onRefresh} className="text-[11px] text-cyan-700 font-semibold min-w-[44px] min-h-[44px]">Muat ulang</button>
        </div>
        <p className="text-[12px] text-slate-500">{error || 'Belum ada data PO aktif. Pastikan API Secret di Atur.'}</p>
        </section>
        <POQuickActions onNavigate={onNavigate} onSelect={setActivePOView} activeView={activePOView} />
      </div>
    );
  }

  const summary = data.summary || {};
  const items = sourceItems;
  const previousItems = previousItemsSnapshot;
  const totalItem = summary.totalItem || 0;
  const menunggu = summary.itemMenunggu || 0;
  const sebagian = summary.itemSebagian || 0;
  const selesai = summary.itemSelesai || 0;
  const pct = (n) => (totalItem > 0 ? Math.round((n / totalItem) * 1000) / 10 : 0);
  const visibleItems = activePOView === 'previous'
    ? previousItems
    : activePOView === 'confirm'
      ? items.filter((it) => it.status !== 'Selesai')
      : items;
  const targetNoPO = activePOView === 'previous' ? previousSnapshot?.noPO : data.noPO;
  const canConfirmTarget = activePOView !== 'previous' && Boolean(targetNoPO);

  return (
    <div className="dashboard-po-layout space-y-4">
      <section className="dashboard-po-summary rounded-2xl bg-white border border-slate-100 shadow-sm p-4 space-y-4" aria-label="Status PO Minggu Ini">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-800">Status PO Minggu Ini</h3>
            <p className="text-[11px] text-slate-500 truncate">
              {data.weekKey ? `${data.weekKey} · ` : ''}{data.noPO ? `No. PO ${data.noPO}` : 'PO aktif'} · {totalItem} item
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-500"
          aria-label="Refresh"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <DonutPO complete={selesai} progress={sebagian} pending={menunggu} />

      <div className="grid grid-cols-3 gap-2 divide-x divide-slate-200">
        <div className="px-1 text-center">
          <p className="text-[11px] font-semibold text-emerald-700">Datang</p>
          <p className="text-lg font-extrabold text-emerald-700 tabular-nums">{pct(selesai)}%</p>
          <p className="text-[10px] text-emerald-600/80 tabular-nums">{selesai} item</p>
        </div>
        <div className="px-1 text-center">
          <p className="text-[11px] font-semibold text-amber-700">Sebagian</p>
          <p className="text-lg font-extrabold text-amber-700 tabular-nums">{pct(sebagian)}%</p>
          <p className="text-[10px] text-amber-600/80 tabular-nums">{sebagian} item</p>
        </div>
        <div className="px-1 text-center">
          <p className="text-[11px] font-semibold text-slate-600">Belum</p>
          <p className="text-lg font-extrabold text-slate-700 tabular-nums">{pct(menunggu)}%</p>
          <p className="text-[10px] text-slate-500 tabular-nums">{menunggu} item</p>
        </div>
      </div>

      <p className="po-period-caption" aria-label="Masa berlaku periode PO">
        <CalendarClock className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span><strong>Periode berlaku:</strong> {formatPOPeriod(data.poStartDate, data.poEndDate, data.weekKey)}</span>
      </p>
      </section>

      <POQuickActions
        onNavigate={onNavigate}
        onSelect={setActivePOView}
        activeView={activePOView}
        currentCount={items.length > 0 ? 1 : 0}
        previousCount={previousItems.length}
        confirmCount={items.filter((it) => it.status !== 'Selesai').length}
      />

      <section id="po-detail-list" className="dashboard-po-details rounded-2xl bg-white border border-slate-100 shadow-sm p-4 space-y-3 scroll-mt-24" aria-label="Daftar detail Purchase Order">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-sm font-extrabold text-slate-900">
              {activePOView === 'previous' ? 'Detail PO Minggu Lalu' : activePOView === 'confirm' ? 'PO yang Perlu Dikonfirmasi' : 'Detail PO Minggu Ini'}
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {activePOView === 'previous'
                ? (previousSnapshot?.weekKey || 'Periode sebelumnya')
                : activePOView === 'confirm'
                  ? 'Utamakan item belum datang atau datang sebagian'
                  : (data.weekKey || 'Periode berjalan')}
              {' · '}{visibleItems.length} item
            </p>
          </div>
          <span className="status-pill status-pill-neutral">{activePOView === 'confirm' ? 'Perlu aksi' : 'Sumber Dashboard'}</span>
        </div>

        {activePOView === 'previous' && previousItems.length > 0 && !previousSnapshot?.noPO && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
            Konfirmasi minggu lalu sementara dikunci. Backend saat ini hanya membaca PO aktif dan belum menerima identitas PO historis saat mencatat kedatangan. Ini mencegah barang minggu lalu salah dicatat ke PO minggu ini.
          </div>
        )}

        {visibleItems.length > 0 ? (
          <div className="space-y-0 divide-y divide-slate-100">
            {visibleItems.map((it, idx) => {
              const badge =
                it.status === 'Selesai'
                  ? 'bg-emerald-50 text-emerald-700'
                  : it.status === 'Sebagian'
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-slate-50 text-slate-600';
              const barPct = it.qtyPO > 0 ? Math.min(100, Math.round((it.qtyDatang / it.qtyPO) * 100)) : 0;
              const isBusy = confirmingId === it.id;
              return (
                <div key={`${activePOView}-${it.id || idx}`} className="py-3 first:pt-0">
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="min-w-0">
                      <p className="text-[13px] font-bold text-slate-800">
                        <span className="text-slate-400 font-semibold mr-1">#{String(it.itemNo || idx + 1).padStart(2, '0')}</span>
                        {it.nama}
                      </p>
                      <p className="text-[11px] text-slate-500">{it.satuan}{it.size ? ` · ${it.size}` : ''} · {it.qtyDatang}/{it.qtyPO}</p>
                      {(it.poCV > 0 || it.poPT > 0) && (
                        <p className="text-[10px] text-slate-500">{it.qtyDatangCV != null && it.qtyDatangPT != null ? `CV: ${it.qtyDatangCV}/${it.poCV} · PT: ${it.qtyDatangPT}/${it.poPT}${it.qtyDatangTidakTerpetakan > 0 ? ` · Tidak terpetakan: ${it.qtyDatangTidakTerpetakan}` : ''}` : 'Rincian kedatangan CV/PT belum diverifikasi backend.'}</p>
                      )}
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${badge}`}>{it.status}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden mb-2">
                    <div
                      className={`h-full rounded-full ${it.status === 'Selesai' ? 'bg-emerald-500' : it.status === 'Sebagian' ? 'bg-amber-400' : 'bg-slate-300'}`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                  {canConfirmTarget ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy || Number(it.qtyPO) <= Number(it.qtyDatang)}
                        onClick={() => openArrivalCart(it, targetNoPO)}
                        className="min-w-[44px] min-h-[44px] rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-2 text-[10px] font-bold text-emerald-800 disabled:opacity-40"
                      >
                        Catat datang
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || Number(it.qtyPO) <= Number(it.qtyDatang)}
                        onClick={() => openArrivalCart(it, targetNoPO)}
                        className="min-w-[44px] min-h-[44px] rounded-lg border border-amber-200 bg-amber-50 px-2 py-2 text-[10px] font-bold text-amber-800 disabled:opacity-40"
                      >
                        Sebagian
                      </button>
                    </div>
                  ) : (
                    <p className="text-[10px] text-slate-400">Konfirmasi belum tersedia karena nomor PO sumber tidak lengkap.</p>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-4 text-center">
            <ClipboardCheck className="mx-auto mb-2 h-6 w-6 text-slate-400" aria-hidden="true" />
            <p className="text-[12px] font-semibold text-slate-700">
              {activePOView === 'previous' ? 'Tidak ada data PO minggu lalu' : activePOView === 'confirm' ? 'Tidak ada item yang menunggu konfirmasi' : 'Belum ada detail item PO'}
            </p>
          </div>
        )}
      </section>

      {arrivalItem && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/50 p-3 sm:items-center" role="presentation">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="po-arrival-title">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h3 id="po-arrival-title" className="text-base font-extrabold text-slate-900">Konfirmasi kedatangan</h3>
                <p className="mt-1 text-[11px] text-slate-500">{arrivalItem.nama} · PO {arrivalTargetNoPO || 'tidak tersedia'}</p>
              </div>
              <button type="button" onClick={closeArrivalCart} disabled={arrivalSaving} className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-500 disabled:opacity-50" aria-label="Tutup formulir">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              Sudah datang: {Number(arrivalItem.qtyDatang) || 0} · Total PO: {Number(arrivalItem.qtyPO) || 0} · Sisa: {Math.max(0, (Number(arrivalItem.qtyPO) || 0) - (Number(arrivalItem.qtyDatang) || 0))}
            </p>
            {(Number(arrivalItem.poCV) || 0) > 0 && (Number(arrivalItem.poPT) || 0) > 0 ? (
              <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">PO terbagi ke CV dan PT. Konfirmasi dinonaktifkan sementara sampai backend dapat menghitung sisa per entitas dengan akurat.</p>
            ) : (
              <p className="mb-3 rounded-xl border border-cyan-100 bg-cyan-50 px-3 py-2 text-[11px] text-cyan-800">Entitas penerimaan: <strong>{(Number(arrivalItem.poPT) || 0) > 0 ? 'PT' : 'CV'}</strong></p>
            )}
            <form onSubmit={(event) => { event.preventDefault(); void submitArrivalCart(); }} className="space-y-3">
              <label className="block text-[12px] font-bold text-slate-700" htmlFor="po-arrival-qty">Qty datang pada penerimaan ini</label>
              <input
                id="po-arrival-qty"
                name="po-arrival-qty"
                type="number"
                inputMode="decimal"
                min="0.001"
                step="any"
                max={Math.max(0, (Number(arrivalItem.qtyPO) || 0) - (Number(arrivalItem.qtyDatang) || 0))}
                value={arrivalQty}
                onChange={(event) => setArrivalQty(event.target.value)}
                placeholder="Masukkan jumlah aktual"
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-900 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
              />
              {arrivalError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[11px] font-semibold text-red-700">{arrivalError}</p>}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button type="button" onClick={closeArrivalCart} disabled={arrivalSaving} className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-bold text-slate-600 disabled:opacity-50">Batal</button>
                <button type="submit" disabled={arrivalSaving} className="rounded-xl bg-[#0f8c91] px-3 py-3 text-sm font-extrabold text-white shadow-md disabled:opacity-50">
                  {arrivalSaving ? 'Menyimpan…' : 'Simpan konfirmasi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}

export default function DashboardPage({ onNavigate, operationalStatus }) {
  const [triangleResetSignal, setTriangleResetSignal] = useState(0);
  const [activeTriangleCard, setActiveTriangleCard] = useState(null);
  // DASHBOARD MASTER SOURCE:
  // Ringkasan total/status/divisi hanya berasal dari Dashboard Live.
  // ALL membaca Stock CV + Stock PT + Stock Bahan Baku untuk daftar item.
  // Baseline November 2026 adalah 193, tetapi angka tidak di-hardcode agar item baru otomatis terhitung.
  // Tidak ada penulisan ke sheet stok dari halaman Dashboard.
  const stockAll = useStock('ALL');
  const stockCV = useStock('CV');
  const stockPT = useStock('PT');
  const allItems = stockAll.items || [];
  const loading = stockAll.loading || stockCV.loading || stockPT.loading;
  const refresh = useCallback(() => {
    void stockAll.refresh({ force: true });
    void stockCV.refresh({ force: true });
    void stockPT.refresh({ force: true });
  }, [stockAll.refresh, stockCV.refresh, stockPT.refresh]);

  const [poData, setPoData] = useState(null);
  const [poLoading, setPoLoading] = useState(true);
  const [poError, setPoError] = useState('');
  const [dashboardData, setDashboardData] = useState(() => getCachedDashboardData());
  const [dashboardLoading, setDashboardLoading] = useState(() => !getCachedDashboardData());
  const [dashboardError, setDashboardError] = useState('');
  const [confirmingId, setConfirmingId] = useState(null);
  const [confirmMsg, setConfirmMsg] = useState('');
  const poSignatureRef = useRef('');
  const poDataRef = useRef(null);
  const dashboardDataRef = useRef(getCachedDashboardData());
  const dashboardSignatureRef = useRef(getDashboardDataSignature(getCachedDashboardData()));
  const historySignatureRef = useRef('');
  const [history, setHistory] = useState(() => getLocalHistory());
  const [homeSuccessReceipt, setHomeSuccessReceipt] = useState(null);
  const loadMovementHistory = useCallback(async () => {
    const local = getLocalHistory();
    setHistory(local);
    if (!navigator.onLine) return;
    try {
      const remote = await fetchDashboardTransactionHistory(7);
      // Riwayat Spreadsheet menjadi sumber utama agar transaksi tidak terhitung
      // ganda dengan cache lokal. Cache lokal tetap menjadi fallback bila sumber kosong.
      setHistory(remote.length ? remote : local);
    } catch (_) {
      // Backend analytics is read-only; keep local history if it is unavailable.
    }
  }, []);

  useEffect(() => {
    const refreshHistory = () => { setHistory(getLocalHistory()); void loadMovementHistory(); };
    window.addEventListener('gudangai-history-changed', refreshHistory);
    void loadMovementHistory();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) void loadMovementHistory();
    }, 60000);
    const onOnline = () => { void loadMovementHistory(); };
    document.addEventListener('visibilitychange', refreshHistory);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('gudangai-history-changed', refreshHistory);
      document.removeEventListener('visibilitychange', refreshHistory);
      window.removeEventListener('online', onOnline);
      clearInterval(timer);
    };
  }, [loadMovementHistory]);

  const stats = useMemo(() => {
    const list = allItems || [];
    let aman = 0; let waspada = 0; let kritis = 0; let totalUnit = 0;
    let cv = { total: 0, unit: 0, aman: 0, waspada: 0, kritis: 0 };
    let pt = { total: 0, unit: 0, aman: 0, waspada: 0, kritis: 0 };
    list.forEach((it) => {
      const cls = classifyItem(it);
      if (cls === 'aman') aman += 1;
      else if (cls === 'waspada') waspada += 1;
      else kritis += 1;
      const unit = Number(it.stok ?? it.stockAkhir ?? 0) || 0;
      totalUnit += unit;
      const ent = String(it.entitas || it.entity || '').toUpperCase();
      const bucket = ent === 'PT' ? pt : cv;
      bucket.total += 1;
      bucket.unit += unit;
      bucket[cls] += 1;
    });
    return {
      total: list.length,
      aman,
      waspada,
      kritis,
      totalUnit,
      cv,
      pt,
    };
  }, [allItems]);

  const loadPO = useCallback(async ({ silent = false } = {}) => {
    if (!silent && !poDataRef.current) setPoLoading(true);
    try {
      const res = await getStatusPO();
      const norm = normalizeStatusPO(res);
      // Status PO hanya berasal dari endpoint backend getStatusPO agar tabel dan donat mengikuti Spreadsheet utama.
      const synced = norm;
      if (synced?.success) {
        const signature = getPODataSignature(synced);
        if (signature !== poSignatureRef.current) {
          poSignatureRef.current = signature;
          poDataRef.current = synced;
          setPoData(synced);
        }
        setPoError('');
      } else if (!poDataRef.current) {
        setPoData(null);
        setPoError(norm?.error || res?.error || 'Gagal memuat Status PO');
      }
    } catch (err) {
      if (!poDataRef.current) setPoError(err?.message || 'Gagal memuat Status PO');
    } finally {
      if (!silent) setPoLoading(false);
    }
  }, []);

  const applyDashboardSnapshot = useCallback((data) => {
    if (!data?.success) return;
    const signature = getDashboardDataSignature(data);
    if (signature !== dashboardSignatureRef.current) {
      dashboardSignatureRef.current = signature;
      dashboardDataRef.current = data;
      setDashboardData(data);
    }
  }, []);

  const loadDashboardData = useCallback(async () => {
    if (!dashboardDataRef.current) setDashboardLoading(true);
    try {
      const res = await getDashboardData();
      if (res?.success) {
        applyDashboardSnapshot(res);
        setDashboardError('');
      } else {
        setDashboardError(res?.error || 'Ringkasan Dashboard Live tidak tersedia.');
      }
    } catch (err) {
      setDashboardError(err?.message || 'Gagal membaca Dashboard Live.');
    } finally {
      setDashboardLoading(false);
    }
  }, [applyDashboardSnapshot]);

  const acceptHomeSuccessReceipt = useCallback((receipt) => {
    if (!receipt?.id || !Number(receipt.count)) return;
    setHomeSuccessReceipt(receipt);
    void loadPO({ silent: true });
    void loadDashboardData();
    void loadMovementHistory();
    window.dispatchEvent(new CustomEvent('gudangai-stock-refresh', { detail: { source: 'home-success-receipt', receiptId: receipt.id } }));
  }, [loadPO, loadDashboardData, loadMovementHistory]);

  useEffect(() => {
    const onHomeSuccess = (event) => acceptHomeSuccessReceipt(event?.detail);
    window.addEventListener('gudangai-home-success', onHomeSuccess);
    const pendingReceipt = getPendingHomeSuccessReceipt();
    if (pendingReceipt) acceptHomeSuccessReceipt(pendingReceipt);
    return () => window.removeEventListener('gudangai-home-success', onHomeSuccess);
  }, [acceptHomeSuccessReceipt]);

  useEffect(() => {
    const onDashboardLiveUpdated = (event) => applyDashboardSnapshot(event?.detail);
    window.addEventListener('gudangai-dashboard-live-updated', onDashboardLiveUpdated);
    return () => window.removeEventListener('gudangai-dashboard-live-updated', onDashboardLiveUpdated);
  }, [applyDashboardSnapshot]);

  useEffect(() => {
    void loadPO();
    void loadDashboardData();
    const refreshSources = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      void loadPO({ silent: true });
      void loadDashboardData();
    };
    const timer = setInterval(refreshSources, 15000); // Dashboard backend polling
    window.addEventListener('online', refreshSources);
    window.addEventListener('gudangai-po-changed', refreshSources);
    document.addEventListener('visibilitychange', refreshSources);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', refreshSources);
      window.removeEventListener('gudangai-po-changed', refreshSources);
      document.removeEventListener('visibilitychange', refreshSources);
    };
  }, [loadPO, loadDashboardData]);

  const handleConfirm = useCallback(async (item, status = 'Selesai', qtyDatang, noPOOverride, entitasOverride, kodeOverride) => {
    if (!item) return;
    setConfirmingId(item.id);
    setConfirmMsg('');
    const qtyPO = Number(item.qtyPO) || 0;
    const alreadyArrived = Math.max(0, Number(item.qtyDatang) || 0);
    const remaining = Math.max(0, qtyPO - alreadyArrived);
    // qtyDatang sent to backend is always the NEW arrival delta, never cumulative.
    const finalQty = qtyDatang != null
      ? Number(qtyDatang) || 0
      : status === 'Selesai'
        ? remaining
        : 0;
    try {
      const res = await confirmPOStatus({
        itemNo: item.itemNo,
        nama: item.nama,
        noPO: noPOOverride || item.noPO || poData?.noPO,
        entitas: entitasOverride || (Number(item.poPT) > 0 && Number(item.poCV) <= 0 ? 'PT' : Number(item.poCV) > 0 && Number(item.poPT) <= 0 ? 'CV' : undefined),
        kode: kodeOverride || (Number(item.poPT) > 0 && Number(item.poCV) <= 0 ? item.kodePT : Number(item.poCV) > 0 && Number(item.poPT) <= 0 ? item.kodeCV : undefined),
        status,
        qtyDatang: finalQty,
      });
      if (res?.success || res?.status === 'OK' || res?.status === 'APPLIED') {
        const label = status === 'Selesai' ? 'Datang' : status === 'Sebagian' ? 'Sebagian' : 'Belum';
        setConfirmMsg(`✓ ${item.nama} → ${label}`);
        try { window.dispatchEvent(new CustomEvent('gudangai-po-changed', { detail: { item, status, qtyDatang: finalQty } })); } catch (_) {}
        await Promise.all([
          loadPO(),
          stockAll.refresh({ force: true }),
          stockCV.refresh({ force: true }),
          stockPT.refresh({ force: true }),
        ]);
        return true;
      } else {
        setConfirmMsg(res?.error || 'Gagal update status');
       return false;
      }
    } catch (err) {
      setConfirmMsg(err?.message || 'Gagal update status');
    } finally {
      setConfirmingId(null);
      setTimeout(() => setConfirmMsg(''), 3200);
    }
  }, [loadPO, poData?.noPO, stockAll.refresh, stockCV.refresh, stockPT.refresh]);

  // No local fallback: totals must never diverge from the Dashboard Live source.
  const dashboardTotalItem = dashboardData?.totalItemAktif ?? dashboardData?.totalItem ?? null;

  const divisionRows = Array.isArray(dashboardData?.statusPerDivisi) ? dashboardData.statusPerDivisi : [];
  const divisionSummary = divisionRows.reduce((acc, row) => ({
    total: acc.total + (Number(row.total ?? row.totalItem) || 0),
    kritis: acc.kritis + (Number(row.kritis) || 0),
  }), { total: 0, kritis: 0 });
  const connectionOnline = operationalStatus?.connection?.online === true && operationalStatus?.connection?.status !== 'error';
  const opsBadge = connectionOnline ? 'Koneksi online' : (operationalStatus?.connection?.status === 'error' ? 'Perlu pemeriksaan' : 'Memeriksa koneksi');
  const poActiveCount = Number(poData?.summary?.totalAktif ?? ((Number(poData?.summary?.itemMenunggu) || 0) + (Number(poData?.summary?.itemSebagian) || 0)));
  const connection = operationalStatus?.connection || {};
  const realtimeStatus = operationalStatus?.realtimeStatus || {};
  const authState = operationalStatus?.authStatus;
  const authLabel = typeof authState === 'string'
    ? authState
    : (authState?.status || authState?.state || (authState?.user ? 'Aktif' : 'Tidak tersedia'));
  const realtimeLabel = realtimeStatus?.state || 'Memeriksa';
  const connectionLastCheck = connection.lastCheck
    ? formatSpreadsheetTimestamp(connection.lastCheck)
    : 'Belum diperiksa';
  const openStatusDetail = (id) => {
    setActiveTriangleCard((current) => (current === id ? null : id));
  };

  const pending = useMemo(() => {
    try {
      const q = getPendingQueue() || [];
      return q.reduce((n, e) => n + (e.items?.length || 0), 0);
    } catch { return 0; }
  }, [allItems, poData]);

  return (
    <div className="ui-page-root dashboard-shell w-full max-w-6xl mx-auto px-3 sm:px-5 lg:px-7 pt-4 pb-24 space-y-4">

     

      {confirmMsg && (
        <p className="rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-700">{confirmMsg}</p>
      )}
      {dashboardError && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-800" role="status">
          Dashboard Live belum berhasil diperbarui: {dashboardError}
          {dashboardData ? ' Menampilkan pembacaan Dashboard Live terakhir yang berhasil.' : ' Total dan status ditahan; tidak diganti hitungan lokal.'}
        </p>
      )}

      {homeSuccessReceipt && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-emerald-900 shadow-sm" role="status" aria-live="polite">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold">{homeSuccessReceipt.count} item berhasil dikonfirmasi di Spreadsheet</p>
              <p className="mt-1 text-[11px] leading-relaxed text-emerald-800">Antrean sukses telah dicatat di Riwayat. Beranda sedang memperbarui Dashboard Live, stok, dan Status PO.</p>
              {homeSuccessReceipt.items?.length ? <p className="mt-1 text-[10px] text-emerald-800">{homeSuccessReceipt.items.slice(0, 3).map((item) => item.nama || item.kode).filter(Boolean).join(' · ')}{homeSuccessReceipt.items.length > 3 ? ' …' : ''}</p> : null}
            </div>
            <button type="button" onClick={() => { acknowledgeHomeSuccessReceipt(homeSuccessReceipt.id); setHomeSuccessReceipt(null); }} aria-label="Tutup konfirmasi sukses" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg p-1 text-emerald-700 hover:bg-emerald-100">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      <section className="dashboard-overview-grid grid grid-cols-1 xl:grid-cols-2 gap-4" aria-label="Ringkasan operasional">
        <div className="xl:col-span-2">
          <DashboardTotals totalItem={dashboardTotalItem} loading={dashboardLoading} />
        </div>
        <div className="xl:col-span-2">
          <DashboardStatusSummary data={dashboardData} loading={dashboardLoading} />
        </div>
        <div className="xl:col-span-2"><StockComparison cv={stats.cv} pt={stats.pt} /></div>
        <div className="xl:col-span-2 dashboard-panel min-w-0">
          <Movement7Days history={history} />
        </div>
     
      </section>
 <div className="gp-shell rounded-2xl px-3 py-3 sm:px-4">
        <div className="gp-triangle-toolbar">
          <h2>Ringkasan Status Operasional</h2>
          <button type="button" onClick={() => setTriangleResetSignal((value) => value + 1)} aria-label="Reset posisi kartu status">Reset posisi</button>
        </div>
        <TriangleStatusStage
          opsCard={{ title: 'Sistem Operasional', badge: opsBadge, icon: <ShieldAlert size={20} aria-hidden="true" /> }}
          divisiCard={{ title: 'Status per Divisi', badge: divisionRows.length ? `${divisionSummary.total.toLocaleString('id-ID')} SKU · ${divisionSummary.kritis.toLocaleString('id-ID')} kritis` : 'Data belum tersedia', icon: <Boxes size={20} aria-hidden="true" /> }}
          poCard={{ title: 'Status PO', badge: poData?.success ? `${poActiveCount.toLocaleString('id-ID')} aktif` : (poLoading ? 'Memuat PO' : 'Data belum tersedia'), icon: <FileText size={20} aria-hidden="true" /> }}
          onCardClick={openStatusDetail}
          resetSignal={triangleResetSignal}
        />
        {activeTriangleCard && (
          <section
            id="triangle-detail-panel"
            data-testid="triangle-detail-panel"
            role="region"
            aria-live="polite"
            aria-label="Detail status terpilih"
            className="mt-3 rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-900">
                {activeTriangleCard === 'ops' ? 'Sistem Operasional' : activeTriangleCard === 'divisi' ? 'Status per Divisi' : 'Status PO'}
              </h3>
              <button type="button" aria-label="Tutup detail" onClick={() => setActiveTriangleCard(null)} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">Tutup</button>
            </div>

            {activeTriangleCard === 'ops' && (
              <div className="mt-3 space-y-3">
                <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-950 via-slate-900 to-cyan-950 p-3 text-white">
                  <div className="flex items-center justify-between gap-2">
                    <div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-cyan-200">Live service monitor</p><p className="mt-1 text-base font-extrabold">Jaringan layanan PWA</p></div>
                    <span className={`rounded-full px-3 py-1 text-[10px] font-bold ${connectionOnline ? 'bg-emerald-400/20 text-emerald-200' : 'bg-amber-400/20 text-amber-200'}`}>{connectionOnline ? 'API ONLINE' : 'PERLU CEK'}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2" aria-label="Koneksi layanan PWA">
                    {[
                      { label: 'API Spreadsheet', state: connectionOnline ? 'Online' : connection.status === 'error' ? 'Error' : 'Checking', ok: connectionOnline },
                      { label: 'Supabase Auth', state: authLabel, ok: authState === 'authenticated' || String(authLabel).toLowerCase() === 'aktif' },
                      { label: 'Realtime', state: realtimeLabel, ok: realtimeStatus?.state === 'online' },
                    ].map((item) => (
                      <div key={item.label} className="rounded-xl border border-white/10 bg-white/10 p-2">
                        <div className={`mb-2 h-1.5 rounded-full ${item.ok ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                        <p className="text-[9px] font-semibold text-slate-200">{item.label}</p>
                        <p className="mt-1 text-[11px] font-extrabold">{item.state}</p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-[10px] text-cyan-100/80">Pemeriksaan terakhir: {connectionLastCheck}</p>
                </div>
                <OperationalConnectionManager authStatus={typeof authState === 'string' ? authState : (authState?.status || authState?.state || 'unknown')} connection={connection} realtimeStatus={realtimeStatus} onCheckSpreadsheet={operationalStatus?.onCheckSpreadsheet} onNavigate={onNavigate} />
                {connection.message && <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{connection.message}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => operationalStatus?.onCheckSpreadsheet?.()} className="inline-flex min-h-[44px] items-center rounded-xl border border-cyan-700 px-4 text-xs font-semibold text-cyan-800 hover:bg-cyan-50">Periksa koneksi</button>
                  <button type="button" onClick={() => onNavigate?.('sync')} className="inline-flex min-h-[44px] items-center rounded-xl bg-cyan-600 px-4 text-xs font-semibold text-white hover:bg-cyan-700">Buka Sinkronisasi</button>
                </div>
              </div>
            )}

            {activeTriangleCard === 'divisi' && (
              <div className="mt-3 space-y-3">
                {divisionRows.length ? (
                  <div className="space-y-3" aria-label="Grafik batang horizontal status divisi">
                    {divisionRows.map((row, idx) => {
                      const total = Math.max(0, Number(row.total ?? row.totalItem) || 0);
                      const aman = Math.max(0, Number(row.aman) || 0);
                      const waspada = Math.max(0, Number(row.waspada) || 0);
                      const kritis = Math.max(0, Number(row.kritis) || 0);
                      const safePct = total ? aman / total * 100 : 0;
                      const warnPct = total ? waspada / total * 100 : 0;
                      const criticalPct = total ? kritis / total * 100 : 0;
                      return (
                        <section key={row.divisi || row.nama || row.name || idx} className="rounded-xl border border-slate-200 bg-white p-3">
                          <div className="flex items-center justify-between gap-2"><h4 className="text-xs font-extrabold text-slate-900">{row.divisi || row.nama || row.name || '-'}</h4><span className="text-[11px] font-bold tabular-nums text-slate-700">{total.toLocaleString('id-ID')} SKU</span></div>
                          <div className="division-horizontal-bar mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`Aman ${aman}, Waspada ${waspada}, Kritis ${kritis}`}>
                            <span className="bg-emerald-500" style={{ width: `${safePct}%` }} />
                            <span className="bg-amber-400" style={{ width: `${warnPct}%` }} />
                            <span className="bg-rose-500" style={{ width: `${criticalPct}%` }} />
                          </div>
                          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                            <div><p className="text-[10px] font-semibold text-emerald-700">Aman</p><p className="text-sm font-black tabular-nums text-emerald-900">{aman.toLocaleString('id-ID')}</p></div>
                            <div><p className="text-[10px] font-semibold text-amber-700">Waspada</p><p className="text-sm font-black tabular-nums text-amber-900">{waspada.toLocaleString('id-ID')}</p></div>
                            <div><p className="text-[10px] font-semibold text-rose-700">Kritis</p><p className="text-sm font-black tabular-nums text-rose-900">{kritis.toLocaleString('id-ID')}</p></div>
                          </div>
                        </section>
                      );
                    })}
                  </div>
                ) : <p className="rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-600">Data status per divisi belum tersedia dari Dashboard Live. Angka tidak dibuat dari stok lokal.</p>}
                <button type="button" onClick={() => onNavigate?.('stok')} className="inline-flex min-h-[44px] items-center rounded-xl bg-cyan-600 px-4 text-xs font-semibold text-white hover:bg-cyan-700">Buka Stok</button>
              </div>
            )}

            {activeTriangleCard === 'po' && (
              <div className="mt-3 space-y-3">
                <ArrivalQuantityDonut items={poData?.items || []} />
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    { label: 'Menunggu', value: poData?.summary?.itemMenunggu ?? 0, tone: 'bg-slate-100 text-slate-800' },
                    { label: 'Sebagian', value: poData?.summary?.itemSebagian ?? 0, tone: 'bg-amber-100 text-amber-900' },
                    { label: 'Selesai', value: poData?.summary?.itemSelesai ?? 0, tone: 'bg-emerald-100 text-emerald-900' },
                  ].map((item) => (
                    <div key={item.label} className={`rounded-xl px-2 py-2 ${item.tone}`}>
                      <p className="text-[10px] font-semibold">{item.label}</p>
                      <p className="text-lg font-black tabular-nums">{Number(item.value) || 0}</p>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-center">
                  <div><p className="text-[10px] text-slate-500">Qty PO</p><p className="text-xs font-bold text-slate-900">{(Number(poData?.summary?.totalPOQty) || 0).toLocaleString('id-ID')}</p></div>
                  <div><p className="text-[10px] text-slate-500">Datang</p><p className="text-xs font-bold text-emerald-700">{(Number(poData?.summary?.totalKonfirmasiQty) || 0).toLocaleString('id-ID')}</p></div>
                  <div><p className="text-[10px] text-slate-500">Sisa</p><p className="text-xs font-bold text-amber-700">{(Number(poData?.summary?.totalSisaQty) || 0).toLocaleString('id-ID')}</p></div>
                </div>
                {poLoading && !poData && <p className="text-xs text-slate-600">Memuat data PO dari Spreadsheet...</p>}
                {poError && !poData && <p role="status" className="text-xs text-rose-700">{poError}</p>}
                {poData?.items?.length ? (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-800">Daftar PO aktif ({poData.items.length} item)</p>
                    <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                      {poData.items.slice(0, 12).map((item) => (
                        <li key={item.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-bold text-slate-900">{item.nama}</p>
                            <p className="mt-0.5 text-[10px] text-slate-500">{item.status} · {item.tglRencana || 'Tanggal belum tersedia'}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-xs font-bold tabular-nums text-slate-900">{(Number(item.qtyDatang) || 0).toLocaleString('id-ID')} / {(Number(item.qtyPO) || 0).toLocaleString('id-ID')}</p>
                            <p className="text-[10px] text-slate-500">Datang / PO</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                    {poData.items.length > 12 && <p className="text-[10px] text-slate-500">Menampilkan 12 dari {poData.items.length} item. Buka halaman PO untuk daftar lengkap.</p>}
                  </div>
                ) : (
                  !poLoading && !poError && <p className="rounded-lg bg-slate-50 px-3 py-3 text-xs text-slate-600">Tidak ada item PO aktif yang dikirim oleh sumber Status PO.</p>
                )}
                <button type="button" onClick={() => onNavigate?.('po')} className="inline-flex min-h-[44px] items-center rounded-xl bg-cyan-600 px-4 text-xs font-semibold text-white hover:bg-cyan-700">Buka Halaman PO</button>
              </div>
            )}
          </section>
        )}
      </div>
      {pending > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-100 px-3 py-2.5 text-[12px] text-amber-800 font-medium">
          {pending} item menunggu sinkronisasi di Antrian.
        </div>
      )}

      <section className="dashboard-quick-links" aria-labelledby="dashboard-quick-links-title">
        <h2 id="dashboard-quick-links-title" className="text-sm font-extrabold tracking-tight text-slate-900">Akses Cepat</h2>
        <div className="mt-2 grid grid-cols-3 gap-2" aria-label="Akses cepat halaman">
          {[
            { label: 'Cek Stok', Icon: Package, target: 'stok', iconClass: 'dashboard-quick-icon-stock' },
            { label: 'Input', Icon: FilePlus2, target: 'input', iconClass: 'dashboard-quick-icon-input' },
            { label: 'Sinkronisasi', Icon: RefreshCw, target: 'sync', iconClass: 'dashboard-quick-icon-sync' }
          ].map(({ label, Icon, target, iconClass }) => (
            <button
              key={target}
              type="button"
              onClick={() => onNavigate?.(target)}
              className="dashboard-quick-card dashboard-3d-card"
            >
              <span className={`dashboard-quick-card-icon ${iconClass}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
              <span className="dashboard-quick-card-label">{label}</span>
              <ArrowUpRight className="dashboard-quick-card-arrow h-4 w-4" aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
