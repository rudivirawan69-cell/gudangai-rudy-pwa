import React, { useEffect, useState } from 'react';
import { Bell, Check, Clock3, Loader2, Plus, Trash2, X } from 'lucide-react';

function toLocalInputValue(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).reduce((result, part) => ({ ...result, [part.type]: part.value }), {});
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function parseWibInput(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day, hour - 7, minute));
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function formatDueDate(value) {
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(value)) + ' WIB';
}

export default function AgentReminderPanel({ open, onClose, items = [], loading = false, locked = false, error = '', onCreate, onComplete, onDelete }) {
  const [title, setTitle] = useState('');
  const [dueAt, setDueAt] = useState(() => toLocalInputValue(new Date(Date.now() + 60 * 60 * 1000)));
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open, onClose]);
  if (!open) return null;

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      const dueAtIso = parseWibInput(dueAt);
      if (!dueAtIso) throw new Error('Tanggal dan waktu reminder tidak valid.');
      await onCreate?.({ title, dueAt: dueAtIso });
      setTitle('');
    } catch (err) {
      setFormError(err?.message || 'Reminder gagal disimpan.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[101] flex items-end justify-center bg-slate-950/60 p-2 sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="agent-reminder-title" className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-700">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-cyan-50 text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200"><Bell className="size-5" /></span>
          <div className="min-w-0 flex-1"><h2 id="agent-reminder-title" className="text-sm font-black text-slate-900 dark:text-white">Reminder Rubee</h2><p className="text-[11px] text-slate-500 dark:text-slate-400">Pengingat pribadi akun ini · waktu Asia/Jakarta</p></div>
          <button type="button" onClick={onClose} autoFocus className="flex size-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 dark:border-slate-700" aria-label="Tutup reminder"><X className="size-4" /></button>
        </header>
        <div className="overflow-y-auto p-4">
          {locked ? <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Login diperlukan untuk menyimpan reminder lintas sesi.</p> : (
            <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border border-cyan-100 bg-cyan-50/70 p-3.5 dark:border-cyan-900/70 dark:bg-cyan-950/20">
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200" htmlFor="agent-reminder-title-input">Yang perlu diingatkan</label>
              <input id="agent-reminder-title-input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required placeholder="Contoh: cek stok Paha Geprek PT" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              <label className="text-[11px] font-bold text-slate-700 dark:text-slate-200" htmlFor="agent-reminder-due">Tanggal dan waktu</label>
              <input id="agent-reminder-due" type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} required className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              {formError && <p role="alert" className="text-xs text-rose-700">{formError}</p>}
              <button type="submit" disabled={busy || !title.trim()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0b2a55] px-4 text-xs font-bold text-white disabled:opacity-50">{busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}Simpan reminder</button>
            </form>
          )}
          {error && <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{error}</p>}
          <h3 className="mb-2 mt-5 text-xs font-extrabold text-slate-800 dark:text-slate-100">Reminder aktif <span className="font-normal text-slate-500">{items.length}</span></h3>
          {loading ? <p role="status" className="py-6 text-center text-xs text-slate-500">Memuat reminder…</p> : !items.length ? <p className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-500 dark:border-slate-700">Belum ada reminder aktif.</p> : (
            <ul className="flex flex-col gap-2">
              {items.map((item) => <li key={item.id} className="flex items-start gap-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                <Clock3 className="mt-0.5 size-4 shrink-0 text-cyan-700 dark:text-cyan-300" />
                <div className="min-w-0 flex-1"><p className="break-words text-xs font-bold text-slate-900 dark:text-white">{item.title}</p><time className="mt-1 block text-[10px] text-slate-500" dateTime={item.due_at}>{formatDueDate(item.due_at)}</time></div>
                <button type="button" onClick={() => onComplete?.(item.id)} aria-label={`Tandai selesai: ${item.title}`} className="flex size-8 shrink-0 items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-50"><Check className="size-4" /></button>
                <button type="button" onClick={() => onDelete?.(item.id)} aria-label={`Hapus reminder: ${item.title}`} className="flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"><Trash2 className="size-4" /></button>
              </li>)}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
