import React, { useCallback, useEffect, useState } from 'react';
import { HOLD_CHUNK_SIZE } from '../data/holdMutationApi';
import './MutasiHoldRiwayatPanel.css';

const EVENT_LABELS = {
  HOLD: 'HOLD',
  RELEASE_HOLD: 'Release Hold',
  HOLD_CANCEL: 'Batal Hold',
  MUTASI_CV_PT: 'Mutasi CV ↔ PT',
};

function parseDirection(direction = '') {
  const parts = String(direction).split(/\s*(?:->|→)\s*/);
  if (parts.length === 2) {
    return { sourceCode: parts[0].trim(), targetCode: parts[1].trim() };
  }
  return { sourceCode: '', targetCode: String(direction).trim() };
}

function formatTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function stableHoldIdempotencyKey(holdId) {
  const value = String(holdId || '');
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `HOLD-${(hash >>> 0).toString(16)}-${value.length.toString(16)}`;
}

function createPairId() {
  const randomId = globalThis.crypto?.randomUUID?.();
  return `PAIR-${randomId || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`}`;
}

function formatFriendlyError(err) {
  if (!err) return 'Terjadi kesalahan.';
  if (err.code === 'LOCK_TIMEOUT') {
    return 'Server sedang memproses transaksi lain (ScriptLock sibuk). Tunggu beberapa detik lalu ulangi dengan tombol yang sama.';
  }
  if (err.code === 'HOLD_ALREADY_TERMINAL') {
    return 'HOLD ini sudah berstatus final (COMPLETED/RELEASED/CANCELLED). Muat ulang antrean aktif.';
  }
  return err.message || 'Permintaan gagal diproses.';
}

/**
 * Panel Antrean Aktif & Riwayat Hold/Mutasi (Code.gs 6.8.8+LOCKED-CHUNK50).
 * Otomatis menyesuaikan 3 mode visual PWA lewat CSS variables (soft_light / deep_ocean / graphite_titanium).
 */
export default function MutasiHoldRiwayatPanel({
  api,
  operator = '',
  activeDate = '',
  themeMode = '',
  laneFilter = '',
}) {
  const [tab, setTab] = useState('active');
  const [queue, setQueue] = useState([]);
  const [queueChunk, setQueueChunk] = useState({ index: 1, size: HOLD_CHUNK_SIZE, totalChunks: 1, returned: 0, max: HOLD_CHUNK_SIZE });
  const [queueTotal, setQueueTotal] = useState(0);

  const [history, setHistory] = useState([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [eventFilter, setEventFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [feedback, setFeedback] = useState(null);

  const [activeMutasi, setActiveMutasi] = useState(null);
  const [mutasiQty, setMutasiQty] = useState('');
  const [mutasiSource, setMutasiSource] = useState('');
  const [mutasiTarget, setMutasiTarget] = useState('');
  const [mutasiNote, setMutasiNote] = useState('');
  const [mutasiPairId, setMutasiPairId] = useState('');
  const [pairIdsByHoldId, setPairIdsByHoldId] = useState({});
  const [ambiguousPairIdsByHoldId, setAmbiguousPairIdsByHoldId] = useState({});
  const [ambiguousHoldActions, setAmbiguousHoldActions] = useState({});
  const [ambiguousHoldRealizations, setAmbiguousHoldRealizations] = useState({});

  const loadActive = useCallback(async (chunkIndex = 1) => {
    setLoading(true);
    try {
      const res = await api.getActiveQueue({ chunk: chunkIndex, chunkSize: HOLD_CHUNK_SIZE, lane: laneFilter });
      setQueue(Array.isArray(res.items) ? res.items : []);
      setQueueTotal(Number(res.count) || 0);
      setQueueChunk(
        res.chunk || {
          index: chunkIndex,
          size: HOLD_CHUNK_SIZE,
          totalChunks: Math.max(1, Math.ceil((Number(res.count) || 0) / HOLD_CHUNK_SIZE)),
          returned: Array.isArray(res.items) ? res.items.length : 0,
          max: HOLD_CHUNK_SIZE,
        }
      );
    } catch (err) {
      setFeedback({ type: 'error', message: formatFriendlyError(err) });
    } finally {
      setLoading(false);
    }
  }, [api, laneFilter]);

  const loadHistory = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const res = await api.getHistory({
        eventType: eventFilter,
        status: statusFilter,
        page,
        pageSize: HOLD_CHUNK_SIZE,
      });
      setHistory(Array.isArray(res.items) ? res.items : []);
      setHistoryTotal(Number(res.total) || 0);
      setHistoryPage(page);
    } catch (err) {
      setFeedback({ type: 'error', message: formatFriendlyError(err) });
    } finally {
      setLoading(false);
    }
  }, [api, eventFilter, statusFilter]);

  useEffect(() => {
    if (tab === 'active') loadActive(1);
    else loadHistory(1);
  }, [tab, loadActive, loadHistory]);

  const openMutasiDialog = (item) => {
    const dir = parseDirection(item.direction);
    const holdKey = String(item.holdId || item.refId);
    const isRecon = item.status === 'NEEDS_RECONCILIATION';
    const pairId = isRecon ? String(item.refId) : (pairIdsByHoldId[holdKey] || createPairId());
    setPairIdsByHoldId((current) => ({ ...current, [holdKey]: pairId }));
    if (isRecon || ambiguousPairIdsByHoldId[holdKey] === pairId) {
      setAmbiguousPairIdsByHoldId((current) => ({ ...current, [holdKey]: pairId }));
    }
    setMutasiPairId(pairId);
    setActiveMutasi(item);
    setMutasiSource(item.holdLane === 'holdMutasi' ? String(item.partnerCode || '') : dir.sourceCode);
    setMutasiTarget(item.holdLane === 'holdMutasi' ? String(item.kode || '') : (dir.targetCode || String(item.kode || '')));
    setMutasiQty(item.sisaQty > 0 ? String(item.sisaQty) : '');
    setMutasiNote(`Mutasi dari ${item.refId}`);
    setFeedback(null);
  };

  const handleExecuteMutasi = async (e) => {
    e.preventDefault();
    if (!activeMutasi || !mutasiPairId) return;
    const holdKey = String(activeMutasi.holdId || activeMutasi.refId);
    const isAmbiguous = ambiguousPairIdsByHoldId[holdKey] === mutasiPairId;
    setBusyId(activeMutasi.refId);
    setFeedback(null);
    try {
      if (isAmbiguous) {
        let historyReadBack;
        let queueReadBack;
        try {
          [historyReadBack, queueReadBack] = await Promise.all([
            api.getHistory({ refId: mutasiPairId, page: 1, pageSize: 20 }),
            api.getActiveQueue({ chunk: 1, chunkSize: HOLD_CHUNK_SIZE }),
          ]);
        } catch (readBackError) {
          setFeedback({
            type: 'error',
            message: `Belum dapat memverifikasi hasil sebelumnya. Tidak ada pengiriman ulang. ${formatFriendlyError(readBackError)}`,
          });
          return;
        }
        const pairEvents = Array.isArray(historyReadBack?.items) ? historyReadBack.items : [];
        const completed = pairEvents.some((event) =>
          event.eventType === 'MUTASI_CV_PT' &&
          event.status === 'COMPLETED' &&
          (event.refId === mutasiPairId || String(event.eventId || '').startsWith(`${mutasiPairId}:`))
        );
        if (completed) {
          setFeedback({ type: 'success', message: `Mutasi ${mutasiPairId} sudah tercatat selesai. Tidak dikirim ulang.` });
          setActiveMutasi(null);
          setAmbiguousPairIdsByHoldId((current) => {
            const next = { ...current };
            delete next[holdKey];
            return next;
          });
          setPairIdsByHoldId((current) => {
            const next = { ...current };
            delete next[holdKey];
            return next;
          });
          await loadActive(queueChunk.index);
          return;
        }
        const reconciliationPending = pairEvents.some((event) =>
          event.eventType === 'MUTASI_CV_PT' && event.status === 'NEEDS_RECONCILIATION'
        ) || (Array.isArray(queueReadBack?.items) && queueReadBack.items.some((event) =>
          event.refId === mutasiPairId && event.status === 'NEEDS_RECONCILIATION'
        ));
        if (reconciliationPending) {
          setFeedback({ type: 'warning', message: `Rekonsiliasi ${mutasiPairId} masih tercatat. Melanjutkan forward-recovery dengan pairId yang sama.` });
        } else {
          setFeedback({ type: 'warning', message: `Read-back belum menemukan penyelesaian ${mutasiPairId}. Retry memakai pairId yang sama untuk menjaga idempotensi.` });
        }
      }

      const isRecon = activeMutasi.status === 'NEEDS_RECONCILIATION';
      const res = await api.executePairedMutation({
        pairId: mutasiPairId,
        holdId: isRecon ? activeMutasi.holdId : activeMutasi.refId,
        sourceCode: mutasiSource.trim().toUpperCase(),
        targetCode: mutasiTarget.trim().toUpperCase(),
        qty: Number(mutasiQty),
        tanggal: activeDate || undefined,
        sourceNote: mutasiNote,
        targetNote: mutasiNote,
        operator,
      });
      setFeedback({
        type: 'success',
        message: `Mutasi selesai (${res.pairId}). ${res.holdLifecycle ? `Status HOLD: ${res.holdLifecycle.status}, sisa ${res.holdLifecycle.sisaQty}.` : ''}`,
      });
      setActiveMutasi(null);
      setAmbiguousPairIdsByHoldId((current) => {
        const next = { ...current };
        delete next[holdKey];
        return next;
      });
      setPairIdsByHoldId((current) => {
        const next = { ...current };
        delete next[holdKey];
        return next;
      });
      await loadActive(queueChunk.index);
    } catch (err) {
      if (err?.ambiguous || err?.code === 'LOCK_TIMEOUT' || err?.status === 'NEEDS_RECONCILIATION') {
        setAmbiguousPairIdsByHoldId((current) => ({ ...current, [holdKey]: mutasiPairId }));
      }
      setFeedback({ type: 'error', message: formatFriendlyError(err) });
      if (err?.code === 'HOLD_ALREADY_TERMINAL') await loadActive(queueChunk.index);
    } finally {
      setBusyId('');
    }
  };

  const handleCompleteIndependentHold = async (item) => {
    const holdId = String(item.holdId || item.refId || '');
    const kode = String(item.kode || '').trim().toUpperCase();
    const entitas = String(item.entitas || '').trim().toUpperCase();
    const qty = Number(item.sisaQty);
    if (!holdId || !kode || !['CV', 'PT'].includes(entitas) || !(qty > 0)) {
      setFeedback({ type: 'error', message: 'Data HOLD tidak lengkap. Tidak ada transaksi yang dikirim.' });
      return;
    }
    if (!window.confirm(`Realisasikan HOLD ${holdId} sebanyak ${qty} ${item.satuan || ''} dari stok ${entitas}? Stok live akan divalidasi ulang sebelum transaksi.`)) return;
    const idempotencyKey = stableHoldIdempotencyKey(holdId);
    const eventId = `HRI-${idempotencyKey}:HOLD_REALIZED`;
    setBusyId(item.refId);
    setFeedback(null);
    try {
      if (ambiguousHoldRealizations[holdId]) {
        let historyReadBack;
        try {
          historyReadBack = await api.getHistory({ holdId, page: 1, pageSize: 200 });
        } catch (readBackError) {
          setFeedback({ type: 'error', message: `Belum dapat memverifikasi hasil realisasi. Tidak ada pengiriman ulang. ${formatFriendlyError(readBackError)}` });
          return;
        }
        const events = Array.isArray(historyReadBack?.items) ? historyReadBack.items : [];
        const prior = events.find((event) => event.eventId === eventId);
        if (prior) {
          if (prior.eventType === 'HOLD' && prior.status === 'COMPLETED' && prior.holdId === holdId) {
            setFeedback({ type: 'success', message: `HOLD ${holdId} sudah terealisasi dan terbukti pada riwayat. Tidak dikirim ulang.` });
            setAmbiguousHoldRealizations((current) => { const next = { ...current }; delete next[holdId]; return next; });
            await loadActive(queueChunk.index);
            return;
          }
          setFeedback({ type: 'error', message: 'Idempotency key realisasi sudah dipakai event lain. Tidak ada pengiriman ulang.' });
          return;
        }
      }
      const result = await api.completeHoldIndependent({
        holdId, kode, qty, entitas, tanggal: activeDate || undefined,
        idempotencyKey, operator,
        keterangan: `Realisasi HOLD independen oleh ${operator || 'operator'}`,
      });
      setFeedback({ type: 'success', message: `HOLD ${holdId} selesai direalisasikan. Transaksi ${result.transactionId || ''} telah diverifikasi.` });
      setAmbiguousHoldRealizations((current) => { const next = { ...current }; delete next[holdId]; return next; });
      await loadActive(queueChunk.index);
    } catch (err) {
      if (err?.ambiguous || err?.code === 'LOCK_TIMEOUT' || err?.status === 'UNKNOWN') {
        setAmbiguousHoldRealizations((current) => ({ ...current, [holdId]: true }));
      }
      setFeedback({ type: 'error', message: formatFriendlyError(err) });
      if (err?.code === 'HOLD_NOT_ACTIVE') await loadActive(queueChunk.index);
    } finally {
      setBusyId('');
    }
  };

  const handleHoldLifecycleAction = async (item, action) => {
    const holdId = String(item.holdId || item.refId);
    const isRelease = action === 'release';
    const eventId = `${holdId}:${isRelease ? 'RELEASE' : 'CANCEL'}`;
    const eventType = isRelease ? 'RELEASE_HOLD' : 'HOLD_CANCEL';
    const terminalStatus = isRelease ? 'RELEASED' : 'CANCELLED';
    const actionLabel = isRelease ? 'Release' : 'Batalkan';
    if (!window.confirm(`${actionLabel} HOLD ${holdId}? Tindakan ini menutup sisa HOLD dan tidak dapat dibatalkan.`)) return;

    setBusyId(item.refId);
    setFeedback(null);
    try {
      if (ambiguousHoldActions[eventId]) {
        let historyReadBack;
        try {
          historyReadBack = await api.getHistory({ holdId, page: 1, pageSize: 200 });
        } catch (readBackError) {
          setFeedback({
            type: 'error',
            message: `Belum dapat memverifikasi ${eventId}. Tidak ada pengiriman ulang. ${formatFriendlyError(readBackError)}`,
          });
          return;
        }
        const events = Array.isArray(historyReadBack?.items) ? historyReadBack.items : [];
        const priorEvent = events.find((event) => event.eventId === eventId);
        if (priorEvent) {
          if (priorEvent.eventType === eventType && priorEvent.status === terminalStatus) {
            setFeedback({ type: 'success', message: `HOLD ${holdId} sudah ${terminalStatus.toLowerCase()}. Tidak dikirim ulang.` });
            setAmbiguousHoldActions((current) => {
              const next = { ...current };
              delete next[eventId];
              return next;
            });
            await loadActive(queueChunk.index);
            return;
          }
          setFeedback({ type: 'error', message: `eventId ${eventId} sudah dipakai oleh event lain. Tidak ada pengiriman ulang.` });
          return;
        }
      }

      const request = {
        holdId,
        reason: isRelease ? 'Release HOLD oleh operator' : 'Pembatalan HOLD oleh operator',
        qtyTarget: item.qtyTarget,
        operator,
        eventId,
      };
      const res = isRelease ? await api.releaseHold(request) : await api.cancelHold(request);
      setFeedback({
        type: 'success',
        message: isRelease
          ? `HOLD ${res.holdId} berhasil di-release.`
          : `HOLD ${res.holdId} berhasil dibatalkan.`,
      });
      setAmbiguousHoldActions((current) => {
        const next = { ...current };
        delete next[eventId];
        return next;
      });
      await loadActive(queueChunk.index);
    } catch (err) {
      if (err?.ambiguous || err?.code === 'LOCK_TIMEOUT') {
        setAmbiguousHoldActions((current) => ({ ...current, [eventId]: true }));
      }
      setFeedback({ type: 'error', message: formatFriendlyError(err) });
      if (err?.code === 'HOLD_ALREADY_TERMINAL') await loadActive(queueChunk.index);
    } finally {
      setBusyId('');
    }
  };

  const handleRelease = (item) => handleHoldLifecycleAction(item, 'release');
  const handleCancel = (item) => handleHoldLifecycleAction(item, 'cancel');

  const historyTotalPages = Math.max(1, Math.ceil(historyTotal / HOLD_CHUNK_SIZE));

  return (
    <section className="hm-panel ui-page-surface" data-theme={themeMode || undefined}>
      <div className="hm-toolbar">
        <div className="hm-tabs" role="tablist" aria-label="Tampilan Hold dan Mutasi">
          <button type="button" className="hm-tab" data-active={tab === 'active'} onClick={() => setTab('active')}>
            Antrean Aktif ({queueTotal})
          </button>
          <button type="button" className="hm-tab" data-active={tab === 'history'} onClick={() => setTab('history')}>
            Riwayat ({historyTotal})
          </button>
        </div>

        <button
          type="button"
          className="hm-btn"
          disabled={loading}
          onClick={() => (tab === 'active' ? loadActive(queueChunk.index) : loadHistory(historyPage))}
        >
          {loading ? 'Memuat...' : 'Muat Ulang'}
        </button>
      </div>

      {feedback && (
        <div className="hm-alert" data-type={feedback.type} role="status">
          {feedback.message}
        </div>
      )}

      {tab === 'history' && (
        <div className="hm-toolbar">
          <select className="hm-select" value={eventFilter} onChange={(e) => setEventFilter(e.target.value)}>
            <option value="">Semua Jenis Event</option>
            <option value="HOLD">HOLD</option>
            <option value="MUTASI_CV_PT">Mutasi CV ↔ PT</option>
            <option value="RELEASE_HOLD">Release Hold</option>
            <option value="HOLD_CANCEL">Batal Hold</option>
          </select>
          <select className="hm-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">Semua Status</option>
            <option value="OPEN">OPEN</option>
            <option value="PARTIAL_FULFILLED">PARTIAL_FULFILLED</option>
            <option value="NEEDS_RECONCILIATION">NEEDS_RECONCILIATION</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="RELEASED">RELEASED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
        </div>
      )}

      {activeMutasi && (
        <form className="hm-alert" onSubmit={handleExecuteMutasi}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>
            {activeMutasi.status === 'NEEDS_RECONCILIATION'
              ? `Retry Rekonsiliasi ${activeMutasi.refId}`
              : `Mutasi Bebas Qty — ${activeMutasi.refId}`}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <input className="hm-input" placeholder="Kode Pengirim" value={mutasiSource} onChange={(e) => setMutasiSource(e.target.value)} disabled={ambiguousPairIdsByHoldId[String(activeMutasi.holdId || activeMutasi.refId)] === mutasiPairId} required />
            <input className="hm-input" placeholder="Kode Penerima" value={mutasiTarget} onChange={(e) => setMutasiTarget(e.target.value)} disabled={ambiguousPairIdsByHoldId[String(activeMutasi.holdId || activeMutasi.refId)] === mutasiPairId} required />
            <input className="hm-input" type="number" min="0.01" step="any" placeholder="Qty (bebas operator)" value={mutasiQty} onChange={(e) => setMutasiQty(e.target.value)} disabled={ambiguousPairIdsByHoldId[String(activeMutasi.holdId || activeMutasi.refId)] === mutasiPairId} required />
            <input className="hm-input" placeholder="Catatan" value={mutasiNote} onChange={(e) => setMutasiNote(e.target.value)} disabled={ambiguousPairIdsByHoldId[String(activeMutasi.holdId || activeMutasi.refId)] === mutasiPairId} />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="hm-btn hm-btn-primary" disabled={busyId === activeMutasi.refId}>
              {busyId === activeMutasi.refId ? 'Memproses...' : 'Kirim Mutasi'}
            </button>
            <button type="button" className="hm-btn" onClick={() => setActiveMutasi(null)}>Tutup</button>
          </div>
        </form>
      )}

      {tab === 'active' ? (
        <>
          {queue.length === 0 ? (
            <div className="hm-muted">{loading ? 'Memuat antrean aktif...' : 'Tidak ada antrean HOLD/mutasi aktif.'}</div>
          ) : (
            queue.map((item) => (
              <div key={item.refId} className="hm-row">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <strong>{item.refId}</strong>
                    <span className="hm-badge" data-status={item.status}>{item.status}</span>
                  </div>
                  <div className="hm-muted">
                    {EVENT_LABELS[item.eventType] || item.eventType} · {item.direction || '-'} · Target {item.qtyTarget} · Realisasi {item.qtyRealized} · Sisa <strong>{item.sisaQty}</strong>
                  </div>
                  <div className="hm-muted">{formatTime(item.timestamp)} {item.note ? `· ${item.note}` : ''}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {item.holdLane === 'holdIndependen' ? (
                    <button type="button" className="hm-btn hm-btn-primary" disabled={busyId === item.refId || item.status !== 'OPEN' || !(Number(item.sisaQty) > 0)} onClick={() => handleCompleteIndependentHold(item)}>
                      {busyId === item.refId ? 'Memproses...' : item.status === 'OPEN' ? 'Realisasi HOLD' : 'Perlu Rekonsiliasi'}
                    </button>
                  ) : (
                    <button type="button" className="hm-btn hm-btn-primary" disabled={busyId === item.refId} onClick={() => openMutasiDialog(item)}>
                      {item.status === 'NEEDS_RECONCILIATION' ? 'Retry Rekonsiliasi' : 'Mutasi'}
                    </button>
                  )}
                  {item.status !== 'NEEDS_RECONCILIATION' && (
                    <>
                      <button type="button" className="hm-btn" disabled={busyId === item.refId} onClick={() => handleRelease(item)}>Release</button>
                      <button type="button" className="hm-btn hm-btn-danger" disabled={busyId === item.refId} onClick={() => handleCancel(item)}>Batal</button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}

          <div className="hm-pagination">
            <span className="hm-muted">
              Chunk {queueChunk.index}/{Math.max(1, queueChunk.totalChunks)} (maks {HOLD_CHUNK_SIZE}/chunk) · {queueChunk.returned} dari {queueTotal} item
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="hm-btn" disabled={loading || queueChunk.index <= 1} onClick={() => loadActive(queueChunk.index - 1)}>
                Sebelumnya
              </button>
              <button type="button" className="hm-btn" disabled={loading || queueChunk.index >= queueChunk.totalChunks} onClick={() => loadActive(queueChunk.index + 1)}>
                Berikutnya
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          {history.length === 0 ? (
            <div className="hm-muted">{loading ? 'Memuat riwayat...' : 'Belum ada riwayat sesuai filter.'}</div>
          ) : (
            history.map((item) => (
              <div key={item.eventId} className="hm-row">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <strong>{item.refId || item.eventId}</strong>
                    <span className="hm-badge" data-status={item.status}>{item.status}</span>
                  </div>
                  <div className="hm-muted">
                    {EVENT_LABELS[item.eventType] || item.eventType} · {item.direction || '-'} · Qty {item.qtyRealized}/{item.qtyTarget} (Sisa {item.sisaQty})
                  </div>
                  <div className="hm-muted">{formatTime(item.timestamp)} {item.note ? `· ${item.note}` : ''}</div>
                </div>
              </div>
            ))
          )}

          <div className="hm-pagination">
            <span className="hm-muted">
              Halaman {historyPage}/{historyTotalPages} · Total {historyTotal} event
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="hm-btn" disabled={loading || historyPage <= 1} onClick={() => loadHistory(historyPage - 1)}>
                Sebelumnya
              </button>
              <button type="button" className="hm-btn" disabled={loading || historyPage >= historyTotalPages} onClick={() => loadHistory(historyPage + 1)}>
                Berikutnya
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
