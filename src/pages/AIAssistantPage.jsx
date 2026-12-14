import React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import useSWR from 'swr';
import { useAuth } from '../hooks/useAuth';
import AgentMemoryPanel from '../components/AgentMemoryPanel';
import AgentReminderPanel from '../components/AgentReminderPanel';
import { createAgentMemory, deleteAgentMemory, listAgentMemories } from '../data/agentMemories';
import { createAgentReminder, deleteAgentReminder, listAgentReminders, parseNaturalReminder, updateAgentReminder } from '../data/agentReminders';
import { formatAgentAttachmentContext, readAndValidateAgentAttachment } from '../ai/agentAttachmentValidation';
import { getAgentRealityReply } from '../ai/agentRealityResponses';
import { findLowStockCrossEntityCandidates, normalizeItemName } from '../ai/mutationAdvisor';
import { callBackendAction, fetchStock } from '../data/api';
import { AlarmClock, ArrowDown, ArrowRight, ArrowUp, Bell, BookOpen, Bot, Boxes, Camera, ClipboardList, FileCode2, FileSearch, Home, ImagePlus, Mic, PackageCheck, Presentation, Send, Share2, ShieldCheck, Sparkles, Square, MessageSquare, Thermometer, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { useVoiceAssistant } from '../ai/useVoiceAssistant';
import RubeeVoiceAvatar from '../components/RubeeVoiceAvatar';

const AGENT_API = (import.meta.env.VITE_GUDANGAI_AI_API_BASE || import.meta.env.VITE_GUDANGAI_AGENT_API || 'https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev').replace(/\/$/, '');
const MAX_HISTORY = 8;
// Jarak (px) dari dasar daftar pesan yang masih dianggap "sedang membaca pesan terbaru".
const STICK_THRESHOLD = 96;

const SKILLS = [
  { id: 'stock', title: 'Analisis Stok', description: 'Evaluasi stok aman, kritis, dan kebutuhan item.', icon: Boxes, prompt: 'Analisis data stok gudang melalui sumber live read-only yang tersedia. Jika data live tidak tersedia, minta operator menempelkan data stok. Pisahkan fakta, risiko, dan rekomendasi; jangan mengarang angka atau saldo.' },
  { id: 'stockout', title: 'Risiko Stok 3 Hari', description: 'Estimasi cakupan stok dari riwayat keluar 30 hari.', icon: AlarmClock, prompt: 'Analisis item yang perlu segera diproses/PO sebelum stok diperkirakan habis dalam 3 hari. Gunakan getStockoutRisk dan, bila tersedia, cocokkan dengan PO aktif. Tampilkan periode, saldo, rata-rata pemakaian, hari cakupan, asumsi, dan data yang belum cukup. Ini estimasi, bukan kepastian. Jangan membuat atau mengirim PO.' },
  { id: 'purchasing', title: 'Purchasing & PO', description: 'Tinjau kebutuhan pembelian dan prioritas PO.', icon: ClipboardList, prompt: 'Evaluasi kebutuhan purchasing dan status PO berdasarkan data read-only yang tersedia. Jika data live tidak tersedia, minta operator menempelkan data PO atau kebutuhan. Periksa prioritas, potensi overstock, dan data yang masih kurang. Jangan membuat atau mengirim PO.' },
  { id: 'codegs', title: 'Code.gs & Sheet', description: 'Telusuri kontrak kode, sheet, dan dampak sinkronisasi.', icon: FileCode2, prompt: 'Bantu audit bug atau perubahan yang menyangkut Code.gs, PWA, dan spreadsheet. Bedakan fakta dari snapshot repository dan data live. Sebut fungsi/action dan sheet/range yang relevan bila ada bukti; uraikan risiko kompatibilitas, tes, serta rencana read-back. Jangan mengklaim mengedit atau men-deploy apa pun.' },
  { id: 'audit', title: 'Audit Transaksi', description: 'Periksa konsistensi catatan masuk, keluar, dan rusak.', icon: FileSearch, prompt: 'Audit transaksi gudang berdasarkan riwayat read-only yang tersedia. Jika data live tidak tersedia, minta operator menempelkan data transaksi. Cari duplikasi, anomali jumlah, tanggal, dan informasi yang belum lengkap. Jangan mengubah transaksi.' },
  { id: 'cold', title: 'Cold Storage', description: 'Checklist kondisi, risiko, dan tindak lanjut.', icon: Thermometer, prompt: 'Buat analisis kondisi cold storage berdasarkan catatan berikut. Bedakan fakta dan dugaan, lalu susun tindakan prioritas. Jangan mengasumsikan suhu sensor yang tidak diberikan.\n\nTempel catatan kondisi:' },
  { id: 'sop', title: 'SOP & Checklist', description: 'Susun langkah kerja dan pemeriksaan operator.', icon: ShieldCheck, prompt: 'Susun SOP/checklist operasional gudang yang ringkas, berurutan, dan mudah dijalankan untuk kebutuhan berikut:' },
  { id: 'report', title: 'Laporan Operasional', description: 'Rangkum progres, kendala, dan rencana tindak lanjut.', icon: PackageCheck, prompt: 'Susun laporan operasional gudang berdasarkan data read-only yang tersedia dan catatan operator. Jika sumber live tidak tersedia, minta catatan atau data pendukung. Kelompokkan hasil, kendala, risiko, dan tindak lanjut. Jangan menambah fakta yang tidak tersedia.' },
  { id: 'meeting', title: 'Meeting Internal', description: 'Siapkan briefing berbasis data live dan sumber.', icon: Presentation, prompt: 'Siapkan materi meeting internal berdasarkan data live yang tersedia. Cantumkan waktu baca dan sumber, ringkasan CV/PT/Bahan Baku, PO, risiko, kendala, keputusan yang diperlukan, dan tindak lanjut hanya bila datanya tersedia. Tandai setiap informasi yang belum terkonfirmasi; jangan mengarang angka atau penanggung jawab.' },
  { id: 'voice', title: 'Narasi & Komunikasi Rubee', description: 'Susun jawaban alami, runtut, dan nyaman didengarkan.', icon: Volume2, prompt: 'Sampaikan jawaban dengan bahasa Indonesia yang alami dan mudah diucapkan. Mulai dengan inti jawaban, lanjutkan fakta dan alasan secara runtut, lalu simpulkan tindakan berikutnya. Gunakan kalimat yang jelas, hindari simbol, tabel yang sulit dibacakan, pengulangan, dan singkatan tanpa penjelasan. Pertahankan angka, satuan, tanggal, sumber, serta batas ketidakpastian secara akurat. Jangan menambahkan fakta yang tidak tersedia.' },
];

function getReply(payload) {
  return String(payload?.reply || payload?.response || payload?.text || '').trim();
}

export default function AIAssistantPage({ onNavigate }) {
  const { accessToken, authStatus, user } = useAuth();
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [attachmentFiles, setAttachmentFiles] = useState([]);
  const [attachmentEntity, setAttachmentEntity] = useState('PT');
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [attachmentValidation, setAttachmentValidation] = useState(null);
  const [attachmentReviewChoices, setAttachmentReviewChoices] = useState({});
  const [agentKnowledge, setAgentKnowledge] = useState(null);
  const reminderKey = accessToken && user?.id ? ['agent-reminders', user.id] : null;
  const { data: reminders = [], error: reminderLoadError, isLoading: remindersLoading, mutate: mutateReminders } = useSWR(reminderKey, () => listAgentReminders(accessToken), { revalidateOnFocus: true, dedupingInterval: 30_000, suspense: false });
  const memoryKey = accessToken && user?.id ? ['agent-memories', user.id] : null;
  const {
    data: memories = [],
    error: memoryLoadError,
    isLoading: memoriesLoading,
    mutate: mutateMemories,
  } = useSWR(memoryKey, () => listAgentMemories(accessToken), { revalidateOnFocus: false, dedupingInterval: 60_000, suspense: false });
  const [memorySaving, setMemorySaving] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [inputMode, setInputMode] = useState('voice');
  const [heroExpanded, setHeroExpanded] = useState(true);
  const [chatHistoryOpen, setChatHistoryOpen] = useState(false);
  const [activeSkill, setActiveSkill] = useState('general');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [health, setHealth] = useState('Memeriksa koneksi Worker AI…');
  const [showJump, setShowJump] = useState(false);
  const controllerRef = useRef(null);
  const cameraInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const composerRef = useRef(null);
  const scrollRef = useRef(null);
  const stickRef = useRef(true);
  const sendMessageRef = useRef(null);
  const autoMutationScanRef = useRef(false);
  const voice = useVoiceAssistant({ onTranscript: (transcript) => sendMessageRef.current?.(transcript, undefined, 'voice') });

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      controllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (authStatus !== 'authenticated') return undefined;
    let active = true;
    callBackendAction('getAgentKnowledge', { mode: 'context' }, 'POST')
      .then((result) => { if (active && result?.success === true) setAgentKnowledge(result); })
      .catch(() => { if (active) setAgentKnowledge(null); });
    return () => { active = false; };
  }, [accessToken, authStatus]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${AGENT_API}/api/agent/health`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload.success !== true) throw new Error(payload.error || `HTTP ${response.status}`);
        setHealth(payload.primaryConfigured ? `Worker aktif · ${payload.model || 'Workers AI'}` : 'Worker merespons, binding AI belum terdeteksi');
      })
      .catch((err) => { if (err.name !== 'AbortError') setHealth('Worker belum dapat dijangkau'); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (authStatus !== 'authenticated' || !accessToken || autoMutationScanRef.current) return undefined;
    autoMutationScanRef.current = true;
    let active = true;
    (async () => {
      try {
        const [stockRes, pendingRes] = await Promise.all([
          fetchStock('ALL', { allowDemo: true }),
          callBackendAction('getPendingAgentDrafts', {}, 'GET').catch(() => ({ drafts: [] })),
        ]);
        if (!active) return;
        const stockItems = Array.isArray(stockRes)
          ? stockRes
          : (Array.isArray(stockRes?.items) ? stockRes.items : (Array.isArray(stockRes?.data) ? stockRes.data : []));
        const candidates = findLowStockCrossEntityCandidates(stockItems, { threshold: 10 }) || [];
        if (!candidates.length) return;
        const pendingDrafts = Array.isArray(pendingRes?.drafts) ? pendingRes.drafts : [];
        const existingNames = new Set(
          pendingDrafts
            .map((draft) => normalizeItemName(draft?.title || draft?.nama || ''))
            .filter(Boolean)
        );
        const newCandidates = candidates.filter((item) => {
          const titleKey = normalizeItemName(item?.title || '');
          const nameKey = normalizeItemName(item?.nama || item?.name || '');
          return (!titleKey || !existingNames.has(titleKey)) && (!nameKey || !existingNames.has(nameKey));
        }).slice(0, 5);
        if (!newCandidates.length) return;
        let stagedCount = 0;
        const now = Date.now();
        for (let idx = 0; idx < newCandidates.length; idx += 1) {
          if (!active) break;
          const item = newCandidates[idx];
          const res = await callBackendAction('stageAgentDraft', {
            draftId: `MUTASI-AUTO-${now}-${idx + 1}`,
            title: item.title,
            reason: item.alasan,
            transactions: item.transactions,
          }, 'POST');
          if (res?.success === true) stagedCount += 1;
        }
        if (active && stagedCount > 0) {
          setMessages((current) => [
            ...current,
            {
              role: 'assistant',
              content: `Terdeteksi ${stagedCount} item stok < 10 pack lintas entitas (CV/PT). Draft rekomendasi mutasi sudah disiapkan ke lonceng Notifikasi Halaman Input untuk persetujuan operator (tanpa mengirim transaksi).`,
            },
          ]);
        }
      } catch {
        // Aman diabaikan jika endpoint atau data stok belum tersedia.
      }
    })();
    return () => { active = false; };
  }, [accessToken, authStatus]);

  const scrollToBottom = useCallback((behavior = 'smooth') => {
    const el = scrollRef.current;
    if (!el) return;
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior });
    else el.scrollTop = el.scrollHeight;
  }, []);

  // Pengguna yang menggulir ke atas tidak ditarik kembali ke bawah.
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distance <= STICK_THRESHOLD;
    stickRef.current = atBottom;
    setShowJump(messages.length > 0 && !atBottom);
  }, [messages.length]);

  useEffect(() => {
    if (stickRef.current) scrollToBottom('smooth');
  }, [messages, loading, error, scrollToBottom]);
  useEffect(() => {
    if (chatHistoryOpen) scrollToBottom('auto');
  }, [chatHistoryOpen, scrollToBottom]);

  const saveMemory = useCallback(async (entry) => {
    if (!accessToken || !user?.id) throw new Error('Login Supabase diperlukan untuk menyimpan memori.');
    setMemorySaving(true);
    try {
      await mutateMemories(async (current = []) => {
        const saved = await createAgentMemory({ ...entry, accessToken, userId: user.id });
        return [saved, ...current].slice(0, 30);
      }, { revalidate: false, rollbackOnError: true });
    } finally {
      setMemorySaving(false);
    }
  }, [accessToken, mutateMemories, user?.id]);

  const removeMemory = useCallback(async (id) => {
    if (!accessToken) throw new Error('Login Supabase diperlukan untuk menghapus memori.');
    await deleteAgentMemory({ accessToken, id });
    await mutateMemories();
  }, [accessToken, mutateMemories]);

  const createReminder = useCallback(async ({ title, dueAt }) => {
    if (!accessToken || !user?.id) throw new Error('Login Supabase diperlukan untuk menyimpan reminder.');
    await createAgentReminder({ accessToken, userId: user.id, title, dueAt });
    await mutateReminders();
  }, [accessToken, mutateReminders, user?.id]);

  const completeReminder = useCallback(async (id) => {
    await updateAgentReminder({ accessToken, id, status: 'completed' });
    await mutateReminders();
  }, [accessToken, mutateReminders]);

  const removeReminder = useCallback(async (id) => {
    await deleteAgentReminder({ accessToken, id });
    await mutateReminders();
  }, [accessToken, mutateReminders]);

  const sendMessage = useCallback(async (rawText, files = attachmentFiles, source = 'text') => {
    const message = String(rawText || '').trim();
    if ((!message && !files.length) || loading || !online) return;
    setInputMode(source);
    setChatHistoryOpen(true);
    voice.stopListening();
    voice.cancelSpeech();
    voice.setThinking();
    const presentReply = (reply) => {
      if (!voice.autoRead || !voice.speakReply(reply)) voice.animateReply(reply);
    };
    const appendImmediateReply = (reply) => {
      setMessages((current) => [...current, { role: 'user', content: message }, { role: 'assistant', content: reply }]);
      if (source === 'text') setHeroExpanded(false);
      presentReply(reply);
    };
    const realityReply = files.length ? null : getAgentRealityReply(message, SKILLS);
    if (realityReply) {
      setDraft('');
      setError('');
      appendImmediateReply(realityReply);
      return;
    }
    const naturalReminder = parseNaturalReminder(message);
    if (naturalReminder) {
      setDraft('');
      setAttachmentFiles([]);
      setError('');
      try {
        await createReminder(naturalReminder);
        const dueLabel = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(naturalReminder.dueAt));
        appendImmediateReply(`Siap, reminder “${naturalReminder.title}” tersimpan untuk ${dueLabel} WIB.`);
      } catch (err) {
        setError(err?.message || 'Reminder gagal disimpan.');
        appendImmediateReply('Reminder belum tersimpan. Silakan periksa status login/koneksi lalu coba lagi.');
      }
      return;
    }
    if (/^(?:lihat|tampilkan|daftar)\s+(?:daftar\s+)?reminder\b/i.test(message)) {
      setDraft('');
      setReminderOpen(true);
      appendImmediateReply(reminders.length ? `Ada ${reminders.length} reminder aktif. Aku tampilkan daftarnya di panel Reminder.` : 'Belum ada reminder aktif yang tersimpan.');
      return;
    }
    if (/^hapus\s+reminder\b/i.test(message)) {
      const query = message.replace(/^hapus\s+reminder\s*/i, '').trim().toLocaleLowerCase('id-ID');
      const target = reminders.find((item) => query && item.title.toLocaleLowerCase('id-ID').includes(query));
      if (target) {
        try { await removeReminder(target.id); appendImmediateReply(`Reminder “${target.title}” sudah dihapus.`); }
        catch (err) { setError(err?.message || 'Reminder gagal dihapus.'); voice.setIdle(); }
      } else {
        setReminderOpen(true);
        appendImmediateReply('Aku belum menemukan reminder dengan judul itu. Silakan pilih dari panel Reminder.');
      }
      setDraft('');
      return;
    }
    if (/mutasi/i.test(message) && /siapkan|buatkan|buat|susun|draft/i.test(message)) {
      setDraft('');
      setError('');
      setLoading(true);
      try {
        let candidates = [];
        try {
          const response = await callBackendAction('getMutationRecommendations', { entitas: 'ALL' }, 'GET');
          if (response?.success === true && Array.isArray(response.recommendations)) {
            candidates = response.recommendations.filter((item) => Array.isArray(item.inputDraftPairs) && item.inputDraftPairs.length === 2);
          }
        } catch {
          // Lanjut ke fallback lokal jika backend getMutationRecommendations gagal.
        }
        if (!candidates.length) {
          const stockRes = await fetchStock('ALL', { allowDemo: true });
          const stockItems = Array.isArray(stockRes)
            ? stockRes
            : (Array.isArray(stockRes?.items) ? stockRes.items : (Array.isArray(stockRes?.data) ? stockRes.data : []));
          const fallbackCandidates = findLowStockCrossEntityCandidates(stockItems, { threshold: 10 }) || [];
          candidates = fallbackCandidates
            .filter((item) => Array.isArray(item?.transactions) && item.transactions.length === 2)
            .map((item) => ({ ...item, inputDraftPairs: item.transactions }));
        }
        if (!candidates.length) { appendImmediateReply('Tidak ada rekomendasi mutasi yang memenuhi syarat untuk disiapkan menjadi draft.'); return; }
        const staged = [];
        for (let index = 0; index < candidates.length; index += 1) {
          const item = candidates[index];
          const pairs = item.inputDraftPairs;
          const fromEntity = item.dariEntitas || item.fromEntity || pairs[0]?.entity || pairs[0]?.entitas || 'CV';
          const toEntity = item.keEntitas || item.toEntity || pairs[1]?.entity || pairs[1]?.entitas || 'PT';
          const title = item.title || `Mutasi ${fromEntity} → ${toEntity}: ${item.nama || item.name || 'Barang'} (${item.qtyDisarankan} ${item.satuan || ''})`.trim();
          const result = await callBackendAction('stageAgentDraft', {
            draftId: `MUTASI-${Date.now()}-${index + 1}`, title, reason: item.alasan || 'Rekomendasi mutasi stok dari backend.',
            transactions: pairs,
          }, 'POST');
          if (result?.success !== true) throw new Error(result?.error || `Draft mutasi ${title} gagal disimpan.`);
          staged.push(title);
        }
        appendImmediateReply(`Berhasil menyiapkan ${staged.length} draft mutasi untuk persetujuan operator. Tidak ada transaksi yang dikirim. Buka Halaman Input lalu ketuk lonceng Notifikasi untuk memeriksa dan menyetujui draft.\n\n${staged.join('\n')}`);
      } catch (err) {
        setError(err?.message || 'Draft mutasi belum berhasil disiapkan.');
        appendImmediateReply('Draft mutasi belum berhasil disiapkan. Tidak ada transaksi yang dikirim; periksa koneksi dan izin operator sebelum mencoba kembali.');
      } finally {
        setLoading(false);
        voice.setIdle();
      }
      return;
    }
    setError('');
    setDraft('');
    stickRef.current = true;
    setShowJump(false);
    const history = messages.slice(-MAX_HISTORY).map(({ role, content }) => ({ role, content }));
    const userContent = message || (files.length ? `Menganalisis lampiran: ${files.map((file) => file.name).join(', ')}` : '');
    setMessages((current) => [...current, { role: 'user', content: userContent }, { role: 'assistant', content: '', pending: true }]);
    setLoading(true);
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      let attachmentContext = '';
      if (files.length) {
        setAttachmentBusy(true);
        const parts = [];
        for (const file of files.slice(0, 4)) {
          const result = await readAndValidateAgentAttachment(file, 'ALL');
          setAttachmentValidation(result);
          if (result.completeness?.ok !== true) {
            const mismatch = result.completeness || {};
            throw new Error(`Rekap belum lengkap (${mismatch.code || 'COMPLETENESS_MISMATCH'}). Selisih baris: ${mismatch.countDiff ?? '—'}; selisih Grand Total: ${mismatch.grandTotalDiff ?? '—'}. Tombol kirim dikunci sampai data lengkap.`);
          }
          if (result.reviewRows?.length) throw new Error('Ada item REVIEW. Pilih entitas CV/PT pada setiap item sebelum memuat rekap ke Halaman Input.');
          parts.push(formatAgentAttachmentContext(result));
        }
        attachmentContext = `\n\nKONTEKS LAMPIRAN (ekstraksi seluruh halaman dan validasi kelengkapan backend):\n${parts.join('\n\n')}`;
        setAttachmentFiles([]);
      }
      const response = await fetch(`${AGENT_API}/api/agent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        credentials: 'omit',
        signal: controller.signal,
        body: JSON.stringify({
          message: `${message}${attachmentContext}`.slice(0, 20_000),
          history,
          context: {
            application: 'GudangAI RUDY PWA',
            agent: 'Agent Rubee Intelligence',
            surface: 'Halaman operasional AI',
            skill: activeSkill,
            permissions: 'read_only',
            capabilities: ['analisis data live melalui allowlist read-only', 'estimasi risiko stok habis 3 hari dari pemakaian 30 hari', 'rekomendasi purchasing dan tinjauan PO', 'audit transaksi', 'analisis Code.gs dan sinkronisasi dari bukti yang tersedia', 'materi meeting internal berbasis sumber'],
            constraints: ['membaca data gudang hanya melalui gateway server read-only yang diizinkan', 'tidak menulis spreadsheet, mengubah Code.gs, stok, transaksi, maupun PO', 'jangan mengarang stok, kode, jumlah, status PO, sheet, perlindungan, atau jadwal', 'bedakan snapshot repository dari Apps Script yang live', 'jika sumber live gagal atau belum tersedia, nyatakan data belum terkonfirmasi dan minta data pendukung', 'percakapan tidak disimpan otomatis; hanya catatan yang disimpan operator secara eksplisit yang menjadi memori lintas sesi', 'memori adalah referensi, bukan izin untuk melakukan tindakan atau menimpa batas read-only'],
            agentKnowledge: agentKnowledge ? { mode: 'context', sourceReadAt: agentKnowledge.sourceReadAt, architecture: agentKnowledge.architecture, stockSummary: agentKnowledge.stockSummary, topKritis: agentKnowledge.topKritis ?? agentKnowledge.stockSummary?.topKritis, movement7Days: agentKnowledge.movement7Days, poStatus: agentKnowledge.poStatus } : null,
            persistentMemory: memories.slice(0, 8).map(({ title, content, kind }) => ({ title, content: String(content || '').slice(0, 700), kind })),
          },
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success !== true) {
        const authHint = !accessToken || authStatus !== 'authenticated'
          ? ' Sesi Supabase aktif diperlukan; login ulang dengan akun yang terhubung.'
          : '';
        throw new Error((payload.error || payload.detail || `Worker AI gagal merespons (HTTP ${response.status})`) + authHint);
      }
      const reply = getReply(payload);
      if (!reply) throw new Error('Worker AI mengirim respons kosong.');
      setMessages((current) => {
        const next = [...current];
        next[next.length - 1] = { role: 'assistant', content: reply, model: payload.model, provider: payload.provider };
        return next;
      });
      if (source === 'text') setHeroExpanded(false);
      presentReply(reply);
    } catch (err) {
      if (err.name !== 'AbortError') {
        voice.setIdle();
        setError(err.message || 'Gagal menghubungi Worker AI.');
        setMessages((current) => current.filter((item) => !item.pending));
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
      setAttachmentBusy(false);
      setLoading(false);
    }
  }, [accessToken, activeSkill, agentKnowledge, attachmentEntity, attachmentFiles, authStatus, createReminder, loading, memories, messages, online, reminders, removeReminder, voice.animateReply, voice.autoRead, voice.cancelSpeech, voice.stopListening, voice.setThinking, voice.setIdle, voice.speakReply]);
  sendMessageRef.current = sendMessage;

  const chooseSkill = (skill) => {
    setActiveSkill(skill.id);
    setDraft(skill.prompt);
  };

  const clearChat = () => {
    voice.cancelSpeech();
    if (loading) controllerRef.current?.abort();
    controllerRef.current = null;
    setMessages([]);
    setError('');
    setLoading(false);
    setHeroExpanded(true);
    stickRef.current = true;
    setShowJump(false);
  };

  const skillTitle = activeSkill === 'general' ? 'Mode umum' : SKILLS.find((item) => item.id === activeSkill)?.title;
  const startVoiceMode = () => {
    voice.stopListening();
    voice.cancelSpeech();
    setInputMode('voice');
    setHeroExpanded(true);
    setChatHistoryOpen(false);
    voice.startListening();
  };
  const dueReminders = reminders.filter((item) => new Date(item.due_at).getTime() <= Date.now());
  const heroCompact = !heroExpanded;
  const resizeComposer = (element) => {
    element.style.height = 'auto';
    const lineHeight = Number.parseFloat(window.getComputedStyle(element).lineHeight) || 24;
    element.style.height = `${Math.min(element.scrollHeight, lineHeight * 4 + 20)}px`;
  };

  useEffect(() => {
    if (composerRef.current) resizeComposer(composerRef.current);
  }, [draft]);
  const shareLatest = async () => {
    const latestReply = [...messages].reverse().find((item) => item.role === 'assistant' && item.content)?.content;
    const summary = latestReply || reminders.map((item) => `${item.title} — ${new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(item.due_at))} WIB`).join('\n') || 'Belum ada ringkasan atau reminder untuk dibagikan.';
    const shareData = { title: 'Ringkasan Rubee 69', text: summary };
    try {
      if (navigator.share && (!navigator.canShare || navigator.canShare(shareData))) {
        try { await navigator.share(shareData); return; }
        catch (err) { if (err?.name === 'AbortError') return; }
      }
      if (navigator.clipboard?.writeText) {
        try { await navigator.clipboard.writeText(summary); return; } catch { /* use file fallback when clipboard permission is unavailable */ }
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([summary], { type: 'text/plain;charset=utf-8' }));
      link.download = 'ringkasan-rubee.txt';
      link.click();
      URL.revokeObjectURL(link.href);
    } catch {
      setError('Ringkasan belum dapat dibagikan. Coba salin teks jawaban secara manual.');
    }
  };

  return (
    <section
      className={`mx-auto flex w-full min-h-0 max-w-4xl flex-col overflow-hidden ${heroCompact ? 'gap-0.5' : 'gap-2.5'}`}
      // Tinggi halaman mengikuti layar; area pesan menggulir sendiri di dalamnya.
      // Sesuaikan --app-chrome (tinggi header + navigasi bawah aplikasi) bila perlu.
      style={{ height: 'calc(100dvh - var(--app-chrome, 9.5rem))', minHeight: 0, boxSizing: 'border-box' }}
      aria-label="Agent Rubee Intelligence"
    >
      <header className={`shrink-0 rounded-2xl border border-slate-200 bg-white px-3 shadow-sm dark:border-slate-700 dark:bg-slate-900 ${heroCompact ? 'ai-rubee-header--compact py-1' : 'py-2.5'}`}>
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <div className="page-title-icon flex size-9 shrink-0 items-center justify-center rounded-xl sm:size-10">
            <Bot className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-[12px] font-black leading-snug text-slate-900 dark:text-white sm:text-[15px]">Agent Rubee Intelligence</h2>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
              <span className={`h-2 w-2 shrink-0 rounded-full ${online ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              <span className="truncate">{online ? health : 'Offline'} · {skillTitle}</span>
            </p>
          </div>
          <button type="button" onClick={() => onNavigate?.('dashboard')} className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800" aria-label="Ke beranda" title="Ke beranda">
            <Home className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setMemoryOpen(true)} className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800" aria-label={`Memori pengembangan, ${memories.length} catatan`} title="Memori pengembangan">
            <BookOpen className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => setChatHistoryOpen((open) => !open)} className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800" aria-label={chatHistoryOpen ? 'Tutup riwayat chat' : 'Buka riwayat chat'} title="Riwayat chat">
            <MessageSquare className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => setReminderOpen(true)} className="relative flex size-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800" aria-label={`Reminder aktif, ${reminders.length}`} title="Reminder">
            <Bell className="h-4 w-4" />
            {dueReminders.length > 0 && <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-rose-500" aria-label="Ada reminder jatuh tempo" />}
          </button>
          <button type="button" onClick={clearChat} disabled={!messages.length && !loading} className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-500 disabled:opacity-40 dark:border-slate-700" aria-label="Hapus percakapan" title="Percakapan baru">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className={`ai-rubee-hero shrink-0 rounded-2xl border border-teal-900/30 bg-gradient-to-br from-[#071e2b] via-[#0b3440] to-[#08252e] px-3 py-2 text-teal-50 ${heroCompact ? 'ai-rubee-hero--compact' : 'text-center'}`} data-testid="rubee-hero" data-mode={heroCompact ? 'compact' : 'full'} data-input-mode={inputMode}>
        <div className={`ai-rubee-hero__identity ${heroCompact ? 'ai-rubee-hero__identity--compact' : 'flex flex-col items-center justify-center gap-3 py-2 text-center'}`} style={heroCompact ? undefined : { flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.75rem', paddingBlock: '0.5rem', textAlign: 'center' }}>
          <div className="ai-rubee-hero__avatar rubee-avatar"><RubeeVoiceAvatar state={loading ? 'thinking' : voice.state} speechAmplitude={voice.speechAmplitude} /></div>
          {heroCompact && <div className="ai-rubee-hero__compact-actions">
            <button type="button" onClick={startVoiceMode} className="ai-rubee-hero__icon-button" aria-label="Mulai bicara ke Rubee"><Mic aria-hidden="true" /></button>
            <button type="button" onClick={() => { voice.stopListening(); voice.stopSpeaking(); }} className="ai-rubee-hero__icon-button" aria-label="Stop atau mute suara"><Square aria-hidden="true" /></button>
            <button type="button" onClick={() => voice.setAutoRead(!voice.autoRead)} aria-pressed={voice.autoRead} className="ai-rubee-hero__icon-button" aria-label={voice.autoRead ? 'Auto-baca ON' : 'Auto-baca OFF'} title={voice.autoRead ? 'Auto-baca ON' : 'Auto-baca OFF'}>{voice.autoRead ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}</button>
            <button type="button" onClick={() => setHeroExpanded(true)} className="ai-rubee-hero__icon-button" aria-label="Perbesar kartu Rubee"><ArrowUp aria-hidden="true" /></button>
          </div>}
        </div>
        {!heroCompact && <div className="ai-rubee-hero__controls mt-3 grid w-full grid-cols-2 gap-2" role="group" aria-label="Kontrol maskot Rubee">
          <button type="button" onClick={startVoiceMode} className="flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl bg-[#073b43] px-2 py-2 text-[11px] font-extrabold text-white sm:text-xs" aria-label="Mulai bicara ke Rubee"><Mic className="mr-2 inline h-4 w-4"/>Mulai bicara</button>
          <button type="button" onClick={() => { voice.stopListening(); voice.stopSpeaking(); }} className="flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl border border-teal-200/30 px-2 py-2 text-[11px] font-bold text-teal-50 sm:text-xs" aria-label="Stop atau mute suara"><Square className="mr-2 inline h-3.5 w-3.5"/>Stop / Mute</button>
          <button type="button" onClick={() => voice.setAutoRead(!voice.autoRead)} aria-pressed={voice.autoRead} className="flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl border border-teal-200/30 px-2 py-2 text-[11px] font-bold text-teal-50 disabled:opacity-50 sm:text-xs">{voice.autoRead ? <><Volume2 className="mr-2 inline h-4 w-4"/>Auto-baca ON</> : <><VolumeX className="mr-2 inline h-4 w-4"/>Auto-baca OFF · Animasi saja</>}</button>
          <button type="button" onClick={() => setHeroExpanded(false)} className="flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl border border-teal-200/30 px-2 py-2 text-[11px] font-bold text-teal-50 sm:text-xs" aria-label="Perkecil kartu Rubee"><ArrowDown className="mr-2 inline h-4 w-4"/>Perkecil</button>
        </div>}
      </div>
      <AgentMemoryPanel
        open={memoryOpen}
        onClose={() => setMemoryOpen(false)}
        items={memories}
        loading={memoriesLoading}
        saving={memorySaving}
        locked={!accessToken || !user?.id}
        error={memoryLoadError ? 'Catatan belum dapat dimuat. Periksa koneksi sesi lalu coba lagi.' : ''}
        onSave={saveMemory}
        onDelete={removeMemory}
      />
      <AgentReminderPanel
        open={reminderOpen}
        onClose={() => setReminderOpen(false)}
        items={reminders}
        loading={remindersLoading}
        locked={!accessToken || !user?.id}
        error={reminderLoadError ? 'Reminder belum dapat dimuat. Periksa koneksi sesi lalu coba lagi.' : ''}
        onCreate={createReminder}
        onComplete={completeReminder}
        onDelete={removeReminder}
      />
      {dueReminders.length > 0 && <button type="button" onClick={() => setReminderOpen(true)} className="shrink-0 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-left text-xs font-semibold text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">Ada {dueReminders.length} reminder jatuh tempo. Buka daftar untuk menandai selesai.</button>}

      {!heroCompact && <div className="-mx-1 shrink-0 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Pilih skill">
        <div className="flex gap-2">
          {SKILLS.map((skill) => {
            const Icon = skill.icon;
            const selected = activeSkill === skill.id;
            return (
              <button key={skill.id} type="button" onClick={() => chooseSkill(skill)} title={skill.description}
                className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-bold transition ${selected ? 'border-cyan-500 bg-cyan-50 text-cyan-800 ring-1 ring-cyan-300 dark:bg-cyan-950/40 dark:text-cyan-200' : 'border-slate-200 bg-white text-slate-700 hover:border-cyan-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'}`}>
                <Icon className="h-4 w-4 text-cyan-700 dark:text-cyan-300" />
                {skill.title}
              </button>
            );
          })}
        </div>
      </div>}

      <div hidden={!chatHistoryOpen} className="relative min-h-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50/90 shadow-sm dark:border-slate-700 dark:bg-slate-950/70">
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="absolute inset-0 flex flex-col gap-4 overflow-y-auto overscroll-contain px-3.5 py-4 pb-12 sm:px-5 [-webkit-overflow-scrolling:touch]"
          role="log"
          aria-live="polite"
          aria-label="Percakapan dengan Rubee"
        >
          {!messages.length && (
            <div className="m-auto my-auto w-full max-w-md py-3 text-center">
              <Sparkles className="mx-auto mb-2 h-7 w-7 text-cyan-600" />
              <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Apa yang perlu dibantu?</h3>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">Pilih aksi cepat atau ketik kebutuhan gudang.</p>
              <div className="mt-3 grid grid-cols-2 gap-2.5" data-testid="agent-quick-actions">
                <button type="button" onClick={() => sendMessage("Cek item kritis hari ini")} disabled={loading || !online} className="flex min-h-[72px] w-full min-w-0 items-center justify-center rounded-xl border border-teal-900/20 bg-white px-3 py-3 text-center text-xs font-extrabold leading-snug text-slate-800 shadow-sm transition hover:border-teal-700/50 hover:bg-teal-50 disabled:opacity-50 dark:border-teal-800/60 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-teal-950/40">Cek Stok Kritis</button>
                <button type="button" onClick={() => sendMessage("Buat draf PO mingguan")} disabled={loading || !online} className="flex min-h-[72px] w-full min-w-0 items-center justify-center rounded-xl border border-teal-900/20 bg-white px-3 py-3 text-center text-xs font-extrabold leading-snug text-slate-800 shadow-sm transition hover:border-teal-700/50 hover:bg-teal-50 disabled:opacity-50 dark:border-teal-800/60 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-teal-950/40">Draf PO Mingguan</button>
                <button type="button" onClick={() => onNavigate?.('po')} className="flex min-h-[72px] w-full min-w-0 items-center justify-center rounded-xl border border-teal-900/20 bg-white px-3 py-3 text-center text-xs font-extrabold leading-snug text-slate-800 shadow-sm transition hover:border-teal-700/50 hover:bg-teal-50 dark:border-teal-800/60 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-teal-950/40">Validasi &amp; Rekap PO</button>
                <button type="button" onClick={() => sendMessage("Audit data transaksi keluar berdasarkan riwayat read-only yang tersedia.")} className="flex min-h-[72px] w-full min-w-0 items-center justify-center rounded-xl border border-teal-900/20 bg-white px-3 py-3 text-center text-xs font-extrabold leading-snug text-slate-800 shadow-sm transition hover:border-teal-700/50 hover:bg-teal-50 dark:border-teal-800/60 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-teal-950/40">Audit Data Keluar</button>
              </div>
            </div>
          )}

          {messages.map((item, index) => (
            <article key={index} className={`max-w-[92%] rounded-2xl px-4 py-3.5 text-[15px] leading-7 shadow-sm sm:max-w-[85%] ${item.role === 'user' ? 'ml-auto bg-[#0b2a55] text-white' : 'mr-auto border border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'}`}>
              <p className="mb-1.5 text-[11px] font-bold opacity-60">{item.role === 'user' ? 'Operator' : `Rubee · ${item.model || 'Workers AI'}`}</p>
              <p className="whitespace-pre-wrap break-words">{item.content || (item.pending ? 'Rubee sedang menganalisis…' : '')}</p>
            </article>
          ))}

          {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs leading-relaxed text-rose-700"><X className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
        </div>

        {showJump && (
          <button type="button" onClick={() => { stickRef.current = true; setShowJump(false); scrollToBottom('smooth'); }}
            className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#0b2a55] px-3.5 py-2 text-xs font-bold text-white shadow-lg">
            <ArrowDown className="h-3.5 w-3.5" /> Pesan terbaru
          </button>
        )}
      </div>
      {!chatHistoryOpen && <div className="min-h-0 flex-1" data-testid="rubee-composer-spacer" aria-hidden="true" />}

      <form onSubmit={(event) => { event.preventDefault(); sendMessage(draft); }} className={`ai-rubee-composer relative z-10 -translate-y-12 shrink-0 rounded-2xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900 ${heroCompact ? 'ai-rubee-composer--compact p-1.5' : 'p-2'}`} data-testid="rubee-composer">
        <label htmlFor="rubee-message" className="sr-only">Instruksi untuk Rubee</label>
        <input ref={(node) => { cameraInputRef.current = node; }} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Ambil foto dengan kamera" onChange={(event) => { setAttachmentValidation(null); setAttachmentReviewChoices({}); setAttachmentFiles((current) => [...current, ...Array.from(event.target.files || [])].slice(0, 4)); event.target.value = ''; }} />
        <input ref={(node) => { fileInputRef.current = node; }} type="file" accept="image/*,application/pdf" multiple className="sr-only" aria-label="Pilih foto atau PDF" onChange={(event) => { setAttachmentFiles((current) => [...current, ...Array.from(event.target.files || [])].slice(0, 4)); event.target.value = ''; }} />
        {attachmentValidation && <section className="mb-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-700" aria-label="Hasil validasi rekap order">
          <p className="font-extrabold text-slate-800 dark:text-white">Validasi rekap · {attachmentValidation.pagesRead}/{attachmentValidation.pageCount} halaman · {attachmentValidation.expectedItemCount} baris · Total {attachmentValidation.expectedGrandTotal}</p>
          {attachmentValidation.completeness?.ok === false && <div role="alert" className="mt-2 rounded-lg border border-rose-300 bg-rose-50 p-2 font-bold text-rose-800">REKAP TIDAK LENGKAP · {attachmentValidation.completeness.code || 'MISMATCH'} · Selisih baris: {attachmentValidation.completeness.countDiff ?? '—'} · Selisih Grand Total: {attachmentValidation.completeness.grandTotalDiff ?? '—'}. Tombol Kirim dikunci.</div>}
          {attachmentValidation.reviewRows?.length > 0 && <div className="mt-2 space-y-2"><p className="font-bold text-amber-700">Pilih entitas untuk item REVIEW:</p>
            {attachmentValidation.reviewRows.map((row,index) => <label key={row.id || row.kode || row.nama || index} className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 p-2 text-amber-950"><span className="min-w-0 truncate">{row.nama || row.rawName || row.name || 'Item perlu review'}</span><select aria-label={`Entitas item review ${index+1}`} value={attachmentReviewChoices[index] || ''} onChange={(e) => setAttachmentReviewChoices((current) => ({ ...current, [index]: e.target.value }))} className="rounded-lg border bg-white p-1.5"><option value="">Pilih CV/PT</option><option value="CV">CV</option><option value="PT">PT</option></select></label>)}
          </div>}
          {attachmentValidation.completeness?.ok === true && attachmentValidation.reviewRows?.length === 0 && <p className="mt-1 text-emerald-700">Jumlah baris dan Grand Total lolos validasi backend.</p>}
          <button type="button" disabled={attachmentValidation.completeness?.ok !== true || (attachmentValidation.reviewRows || []).some((_,index) => !attachmentReviewChoices[index])} onClick={() => {
            const rows = attachmentValidation.items || [];
            const reviewByName = new Map((attachmentValidation.reviewRows || []).map((row,index) => [String(row.nama || row.rawName || row.name || ''), attachmentReviewChoices[index]]));
            const mapped = rows.map((row,index) => ({ ...row, entity: row.entitas || row.entity || reviewByName.get(String(row.nama || row.rawName || row.name || '')) || attachmentEntity }));
            const entities = [...new Set(mapped.map((row) => String(row.entity || '').toUpperCase()).filter((value) => value === 'CV' || value === 'PT'))];
            if (entities.length !== 1 || mapped.some((row) => !row.kode && !row.kodeBarang)) { setError('Hasil rekap harus memiliki kode master dan satu entitas yang konsisten. Pisahkan rekap CV dan PT bila hasilnya campuran.'); return; }
            const cart = mapped.map((row,index) => ({ kode: row.kode || row.kodeBarang, nama: row.nama || row.name || row.rawName || '', satuan: row.satuan || 'Pack', qty: Number(row.totalQty ?? row.qty), keterangan: 'REKAP ORDER PDF', clientItemId: `PDF-${Date.now()}-${index}` }));
            localStorage.setItem('gudangai_input_draft_v1', JSON.stringify({ version:1, savedAt:Date.now(), entity:entities[0], txType:'masuk', tanggal:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta'}).format(new Date()), accuracy:null, cart, pdfReview:[], reviewSourceLabel:'PDF' }));
            onNavigate?.('input');
          }} className="mt-3 w-full rounded-lg bg-cyan-700 px-3 py-2 font-bold text-white disabled:opacity-40">Muat hasil tervalidasi ke Halaman Input</button>
        </section>}
        {attachmentFiles.length > 0 && <div className="mb-2 flex flex-wrap items-center gap-1.5" aria-label="Lampiran terpilih">
          <label htmlFor="attachment-entity" className="sr-only">Entitas master SKU</label>
          <select id="attachment-entity" value={attachmentEntity} onChange={(event) => setAttachmentEntity(event.target.value)} className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white" aria-label="Entitas SKU lampiran"><option value="PT">Master PT</option><option value="CV">Master CV</option></select>
          {attachmentFiles.map((file, index) => <span key={`${file.name}-${index}`} className="inline-flex max-w-44 items-center gap-1 rounded-lg bg-cyan-50 px-2 py-1 text-[11px] text-cyan-900 dark:bg-cyan-950/50 dark:text-cyan-100"><span className="truncate">{file.name}</span><button type="button" onClick={() => { setAttachmentValidation(null); setAttachmentReviewChoices({}); setAttachmentFiles((current) => current.filter((_, currentIndex) => currentIndex !== index)); }} aria-label={`Hapus lampiran ${file.name}`}><X className="size-3" /></button></span>)}
          {attachmentBusy && <span role="status" className="text-[11px] text-slate-500">Membaca lampiran…</span>}
        </div>}
        <textarea ref={composerRef} id="rubee-message" rows={1} maxLength={4000} value={draft} onChange={(event) => { setDraft(event.target.value); resizeComposer(event.currentTarget); }} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { if (event.nativeEvent.isComposing || event.keyCode === 229) return; event.preventDefault(); sendMessage(draft); } }} placeholder="Tulis kebutuhan operasional…" disabled={loading || !online} className={`max-h-28 ${heroCompact ? 'min-h-10' : 'min-h-11'} w-full resize-none rounded-xl bg-slate-50 px-3 py-2.5 text-[15px] leading-6 text-slate-800 outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-cyan-300 disabled:opacity-50 dark:bg-slate-800 dark:text-white`} />
        <div className="ai-rubee-composer__controls mt-2 flex items-center justify-between gap-2" role="group" aria-label="Kontrol pesan">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => cameraInputRef.current?.click()} disabled={loading || !online || attachmentFiles.length >= 4} className="flex size-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200" aria-label="Ambil foto dokumen atau barang"><Camera className="size-4" /></button>
            <button type="button" onClick={() => fileInputRef.current?.click()} disabled={loading || !online || attachmentFiles.length >= 4} className="flex size-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200" aria-label="Lampirkan foto atau PDF"><ImagePlus className="size-4" /></button>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={shareLatest} className="flex size-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-200" aria-label="Bagikan ringkasan Rubee"><Share2 className="size-4" /></button>
            <button type="submit" disabled={(!draft.trim() && !attachmentFiles.length) || loading || !online || attachmentValidation?.completeness?.ok === false || (attachmentValidation?.reviewRows?.length > 0)} className="flex size-11 items-center justify-center rounded-xl bg-[#0b2a55] text-white disabled:opacity-40" aria-label="Kirim ke Rubee">
              {loading ? <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <Send className="size-4" />}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
