import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeftRight, CheckCircle2, Loader2, Save, ShoppingCart, X } from 'lucide-react';
import './mutation-recommendation-card.css';

function numberOrZero(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function getSafeMaximum(item) {
  const sourceStock = numberOrZero(item.fromStock ?? item.partnerStock);
  const sourceMinimum = numberOrZero(item.fromMinimum ?? item.fromMin ?? item.sourceMinimum);
  const targetStock = numberOrZero(item.toStock ?? item.currentStock);
  const targetMinimum = numberOrZero(item.toMinimum ?? item.toMin ?? item.targetMinimum);
  const sourceSurplus = Math.max(0, sourceStock - sourceMinimum);
  const targetDeficit = targetMinimum > 0 ? Math.max(0, targetMinimum - targetStock) : Number.POSITIVE_INFINITY;
  return Math.min(sourceSurplus, targetDeficit);
}

function dateLabel(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Waktu pembacaan tidak valid';
  return date.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }) + ' WIB';
}

export default function MutationRecommendationCard({ item, onSaveDraft, saving = false, disabled = false }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [qtyInput, setQtyInput] = useState(String(item?.suggestedQty ?? item?.qtyDisarankan ?? 1));
  const [noteInput, setNoteInput] = useState(String(item?.reason || item?.alasan || ''));
  const [feedback, setFeedback] = useState(null);
  const qtyRef = useRef(null);
  const safeMaximum = useMemo(() => getSafeMaximum(item || {}), [item]);
  const nama = item?.nama || item?.itemName || 'Barang';
  const satuan = item?.satuan || item?.unit || 'Pack';
  const fromEntity = String(item?.fromEntity || item?.sourceEntity || '').toUpperCase();
  const toEntity = String(item?.toEntity || item?.targetEntity || '').toUpperCase();
  const fromStock = numberOrZero(item?.fromStock ?? item?.partnerStock);
  const toStock = numberOrZero(item?.toStock ?? item?.currentStock);
  const fromMinimum = numberOrZero(item?.fromMinimum ?? item?.fromMin ?? item?.sourceMinimum);
  const toMinimum = numberOrZero(item?.toMinimum ?? item?.toMin ?? item?.targetMinimum);
  const suggestedQty = Number(item?.suggestedQty ?? item?.qtyDisarankan ?? 0);

  useEffect(() => {
    if (!modalOpen) return undefined;
    const frame = window.requestAnimationFrame(() => qtyRef.current?.focus());
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !saving) setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [modalOpen, saving]);

  const saveDraft = async (quantity) => {
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setFeedback({ type: 'error', text: 'Masukkan jumlah mutasi lebih dari 0.' });
      return;
    }
    if (!Number.isFinite(safeMaximum) || qty > safeMaximum) {
      setFeedback({
        type: 'error',
        text: 'Jumlah melebihi surplus aman. Maksimal ' + safeMaximum + ' ' + satuan + ' agar stok asal tetap di atas minimum dan defisit tujuan tidak terlampaui.',
      });
      return;
    }
    const readAtRaw = String(item?.stockReadAt || item?.sourceReadAt || '');
    if (!Number.isFinite(Date.parse(readAtRaw))) {
      setFeedback({ type: 'error', text: 'Waktu pembacaan stok live tidak valid. Muat ulang stok terlebih dahulu.' });
      return;
    }
    if (noteInput.trim().length > 1000) {
      setFeedback({ type: 'error', text: 'Catatan maksimal 1.000 karakter.' });
      return;
    }
    if (typeof onSaveDraft !== 'function') {
      setFeedback({ type: 'error', text: 'Penyimpanan draft belum tersedia.' });
      return;
    }
    setFeedback(null);
    const recommendation = {
      ...item,
      stockReadAt: readAtRaw,
      suggestedQty: qty,
      ...(noteInput.trim() ? { reason: noteInput.trim(), alasan: noteInput.trim() } : {}),
    };
    try {
      const result = await onSaveDraft(recommendation);
      if (result === false || result?.ok === false) {
        setFeedback({ type: 'error', text: result?.error || 'Draft belum tersimpan. Periksa pesan status dan coba lagi.' });
        return;
      }
      setFeedback({ type: 'ok', text: 'Draft tersimpan di Supabase. Belum ada transaksi atau perubahan stok.' });
      setModalOpen(false);
    } catch (error) {
      setFeedback({ type: 'error', text: error?.message || 'Gagal menyimpan draft mutasi.' });
    }
  };

  return (
    <>
      <article className="mrc-card" aria-label={'Rekomendasi mutasi ' + nama}>
        <div className="mrc-card__header">
          <div className="mrc-card__identity">
            <h4 className="mrc-title">{nama} · {suggestedQty} {satuan}</h4>
            <p className="mrc-route">{fromEntity} {fromStock} (min. {fromMinimum}) → {toEntity} {toStock} (min. {toMinimum})</p>
          </div>
          <span className="mrc-badge">Rebalance</span>
        </div>
        <p className="mrc-reason">{item?.reason || item?.alasan || 'Rekomendasi berdasarkan pembacaan stok live.'}</p>
        <p className="mrc-meta">Dibaca: {dateLabel(item?.stockReadAt || item?.sourceReadAt)} · kecocokan nama, satuan, dan ukuran.</p>
        <div className="mrc-actions">
          <button type="button" onClick={() => { setQtyInput(String(suggestedQty)); setNoteInput(String(item?.reason || item?.alasan || '')); setFeedback(null); setModalOpen(true); }} disabled={disabled || saving} className="mrc-button mrc-button--primary">
            <ShoppingCart size={16} aria-hidden="true" /> Siapkan Mutasi
          </button>
          <button type="button" onClick={() => void saveDraft(suggestedQty)} disabled={disabled || saving} className="mrc-button mrc-button--secondary">
            {saving ? <Loader2 size={16} className="mrc-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
            {saving ? 'Menyimpan…' : 'Simpan Draft'}
          </button>
        </div>
        {feedback && !modalOpen && (
          <p className={'mrc-feedback mrc-feedback--' + feedback.type} role="status" aria-live="polite">
            {feedback.type === 'ok' ? <CheckCircle2 size={16} aria-hidden="true" /> : <AlertCircle size={16} aria-hidden="true" />}
            {feedback.text}
          </p>
        )}
      </article>

      {modalOpen && (
        <div className="mrc-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModalOpen(false); }}>
          <section className="mrc-modal" role="dialog" aria-modal="true" aria-labelledby="mrc-modal-title">
            <header className="mrc-modal__header">
              <div>
                <h3 id="mrc-modal-title"><ArrowLeftRight size={17} aria-hidden="true" /> Keranjang Validasi Mutasi</h3>
                <p>{nama}</p>
              </div>
              <button type="button" className="mrc-close" onClick={() => setModalOpen(false)} disabled={saving} aria-label="Tutup keranjang"><X size={18} aria-hidden="true" /></button>
            </header>
            <div className="mrc-route-grid">
              <div className="mrc-stat">
                <span>Asal · Keluar</span><strong>{fromEntity}</strong><small>Stok {fromStock} · minimum {fromMinimum}</small>
              </div>
              <div className="mrc-stat">
                <span>Tujuan · Masuk</span><strong>{toEntity}</strong><small>Stok {toStock} · minimum {toMinimum}</small>
              </div>
            </div>
            <label className="mrc-field">
              <span>Jumlah mutasi ({satuan})</span>
              <input ref={qtyRef} type="number" inputMode="decimal" min="0.001" step="any" value={qtyInput} onChange={(event) => setQtyInput(event.target.value)} />
              <small>Rekomendasi {suggestedQty} {satuan} · batas aman {safeMaximum} {satuan}</small>
            </label>
            <label className="mrc-field">
              <span>Catatan / alasan (opsional)</span>
              <textarea rows={2} maxLength={1000} value={noteInput} onChange={(event) => setNoteInput(event.target.value)} placeholder="Contoh: Pemenuhan stok kritis / kebutuhan operasional" />
            </label>
            {feedback && (
              <p className={'mrc-feedback mrc-feedback--' + feedback.type} role="alert" aria-live="polite">
                {feedback.type === 'ok' ? <CheckCircle2 size={16} aria-hidden="true" /> : <AlertCircle size={16} aria-hidden="true" />}
                {feedback.text}
              </p>
            )}
            <div className="mrc-modal__actions">
              <button type="button" className="mrc-button mrc-button--primary mrc-button--wide" onClick={() => void saveDraft(qtyInput)} disabled={saving}>
                {saving ? <Loader2 size={16} className="mrc-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
                {saving ? 'Menyimpan draft…' : 'Simpan Draft Supabase'}
              </button>
              <p className="mrc-footnote">Draft menunggu pemeriksaan dan persetujuan operator. Tidak ada transaksi stok yang dibuat pada tahap ini.</p>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
