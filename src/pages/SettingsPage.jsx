import { useState, useEffect, useCallback } from 'react';
import {
  User, Link2, KeyRound, Settings as SettingsIcon, LogOut, Shield,
  CheckCircle2, XCircle, ChevronRight, Palette, Sun, Moon, Layers, Eye, EyeOff, Mail,
} from 'lucide-react';
import { useAuth, DEFAULT_PROFILE_PHOTO } from '../hooks/useAuth';
import { useBootstrapRevision } from '../hooks/useBootstrapRevision';
import { useTheme } from '../hooks/useTheme';
import {
  getApiUrl, setApiUrl, getApiSecret, setApiSecret, healthCheck,
  getPendingQueue,
} from '../data/api';

const DECEMBER_FRONT_SHEET = {
  id: '1uMxklhGiDSKGiD07N3PQ9B391CK6on1t8HhAGFGZlmI',
  url: 'https://docs.google.com/spreadsheets/d/1uMxklhGiDSKGiD07N3PQ9B391CK6on1t8HhAGFGZlmI/edit',
  title: "COLD STORAGE DESEMBER '26",
};
const DECEMBER_BACK_SHEET = {
  id: '1aBsJsn88R7CtWxrJ5n85RmrDWCYJybslo8ZYW649reM',
  url: 'https://docs.google.com/spreadsheets/d/1aBsJsn88R7CtWxrJ5n85RmrDWCYJybslo8ZYW649reM/edit',
  title: "COLSTOR BELAKANG DESEMBER '26",
};

const THEME_ICONS = {
  soft_light: Sun,
  deep_ocean: Moon,
  graphite_titanium: Layers,
};

const AVATAR_SRC = DEFAULT_PROFILE_PHOTO;
const PHOTO_MAX_EDGE = 512;
const PHOTO_QUALITY = 0.72;

function formatConnLabel(data) {
  if (!data) return 'Terhubung';
  const v = data.version || data.data?.version || '';
  const b = data.build || data.data?.build || '';
  return [ 'Terhubung', v, b ? `build ${b}` : '' ].filter(Boolean).join(' · ');
}

/** Kompres foto ke dataURL JPEG (max edge 512px) agar localStorage tidak membengkak. */
function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format foto tidak didukung.'));
      img.onload = () => {
        const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          resolve(canvas.toDataURL('image/jpeg', PHOTO_QUALITY));
        } catch {
          resolve(String(reader.result || ''));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function MenuRow({ icon: Icon, iconBg, title, subtitle, onClick, right, danger }) {
  return (
    <button type="button" onClick={onClick}
      className={`menu-row settings-menu-row w-full flex items-center gap-3 px-4 py-3.5 text-left ${
        danger ? 'is-danger' : ''
      }`}>
      <span className={`settings-menu-icon w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBg}`}>
        <Icon className="w-4.5 h-4.5" />
      </span>
      <span className="flex-1 min-w-0">
        <span className={`block text-sm font-semibold settings-menu-title ${danger ? 'is-danger' : ''}`}>{title}</span>
        {subtitle && <span className="block text-[11px] settings-menu-sub truncate mt-0.5">{subtitle}</span>}
      </span>
      {right || <ChevronRight className="w-4 h-4 settings-menu-chevron shrink-0" />}
    </button>
  );
}

function Avatar({ name, photo, size = 'md' }) {
  const [err, setErr] = useState(false);
  const dim = size === 'lg' ? 'w-14 h-14' : 'w-10 h-10';
  const text = size === 'lg' ? 'text-xl' : 'text-sm';
  const letter = (
    <div className={`${dim} rounded-2xl bg-gradient-to-br from-cyan-500 to-[#0b2a55] flex items-center justify-center text-white ${text} font-extrabold shadow-md ring-2 ring-white/40 shrink-0`}>
      {(name || 'R').charAt(0).toUpperCase()}
    </div>
  );
  const src = photo || AVATAR_SRC;
  if (err || !src) return letter;
  return (
    <img
      key={String(src).slice(0, 48)}
      src={src}
      alt={name || 'Avatar'}
      onError={() => setErr(true)}
      className={`${dim} rounded-full object-cover object-top aspect-square shadow-none ring-0 shrink-0 bg-slate-200`}
    />
  );
}

export default function SettingsPage({ onNavigate }) {
  const { user, updateProfile, changePin, logout } = useAuth();
  const { theme, setTheme, themes, meta } = useTheme();
  const [apiUrl, setApiUrlState] = useState('');
  const [apiSecret, setApiSecretState] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [connStatus, setConnStatus] = useState('idle');
  const [connMessage, setConnMessage] = useState('');
  const [username, setUsername] = useState(user?.name || '');
  const [profileMsg, setProfileMsg] = useState('');
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinMsg, setPinMsg] = useState('');
  const [pendingCount, setPendingCount] = useState(0);
  const [panel, setPanel] = useState(null);
  const [showAuthInfo, setShowAuthInfo] = useState(false);
  const [showLogout, setShowLogout] = useState(false);
  const bootstrapRevision = useBootstrapRevision();

  useEffect(() => {
    setApiUrlState(getApiUrl());
    setApiSecretState(getApiSecret());
    setPendingCount(getPendingQueue().length);
    const onQueue = () => setPendingCount(getPendingQueue().length);
    window.addEventListener('gudangai-queue-changed', onQueue);
    return () => window.removeEventListener('gudangai-queue-changed', onQueue);
  }, [bootstrapRevision]);

  const handleTestConnection = useCallback(async () => {
    if (!apiUrl.trim() && !getApiUrl()) {
      setConnStatus('fail');
      setConnMessage('Masukkan URL Apps Script terlebih dahulu.');
      return;
    }
    setConnStatus('testing');
    setConnMessage('Menguji koneksi...');
    try {
      if (apiUrl.trim()) setApiUrl(apiUrl.trim());
      if (apiSecret.trim()) setApiSecret(apiSecret.trim());
      const res = await healthCheck();
      if (res?.ok) {
        setConnStatus('ok');
        setConnMessage(formatConnLabel(res.data || res));
      } else {
        setConnStatus('fail');
        setConnMessage(res?.error || res?.message || 'Koneksi gagal');
      }
    } catch (e) {
      setConnStatus('fail');
      setConnMessage(e.message || 'Koneksi gagal');
    }
  }, [apiUrl, apiSecret]);

  const handleSaveUrl = () => {
    setApiUrl(apiUrl.trim());
    setApiSecret(apiSecret.trim());
    setConnMessage('URL & secret disimpan.');
  };

  const handlePhotoPick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProfileMsg('Pilih file gambar (JPG/PNG/WebP).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setProfileMsg('Foto terlalu besar (max 8 MB sebelum kompresi).');
      return;
    }
    setPhotoBusy(true);
    setProfileMsg('Mengompresi foto…');
    try {
      const dataUrl = await compressImageFile(file);
      setPhotoPreview(dataUrl);
      setProfileMsg('Foto siap (sudah dikompresi) — tekan Simpan Profil.');
    } catch (err) {
      setProfileMsg(err.message || 'Gagal memproses foto.');
    } finally {
      setPhotoBusy(false);
      e.target.value = '';
    }
  };

  const handleSaveProfile = () => {
    const name = username.trim() || user?.name || 'Rudi';
    updateProfile({ name, photo: photoPreview || user?.photo || '' });
    setProfileMsg('Profil disimpan.');
    setPhotoPreview('');
  };

  const handleChangePin = () => {
    if (!/^[0-9]{4,6}$/.test(newPin)) {
      setPinMsg('PIN harus 4–6 digit angka.');
      return;
    }
    if (newPin !== confirmPin) {
      setPinMsg('Konfirmasi PIN tidak cocok.');
      return;
    }
    changePin(newPin);
    setPinMsg('PIN diperbarui.');
    setNewPin(''); setConfirmPin('');
  };

  const connSubtitle =
    connStatus === 'ok' ? connMessage || 'Terhubung' :
    connStatus === 'fail' ? 'Gagal — cek URL / secret' :
    connStatus === 'testing' ? 'Menguji...' :
    'Uji koneksi ke Apps Script';

  const isSupabaseSession = Boolean(user?.email);

  return (
    <div className="settings-page space-y-3 pb-6">
      <div className="settings-profile-summary flex items-center gap-3 rounded-2xl bg-white/95 border border-slate-200 shadow-sm px-3.5 py-3">
        <Avatar name={user?.name || 'Rudi'} photo={user?.photo} size="lg" />
        <div className="flex-1 min-w-0">
          <p className="text-base font-extrabold text-slate-900 truncate">{user?.name || 'Rudi'}</p>
          <p className="text-[11px] text-slate-600 font-medium">{user?.email || 'Mode lokal · AI nonaktif'}</p>
        </div>
        <span className="status-pill status-pill-neutral shrink-0">{isSupabaseSession ? 'Supabase' : 'Lokal'}</span>
      </div>

      <div className="settings-auth-card rounded-2xl border border-cyan-200/80 bg-cyan-50/80 overflow-hidden">
        <button type="button" onClick={() => setShowAuthInfo((v) => !v)}
          className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left"
          aria-expanded={showAuthInfo}>
          <Shield className="w-4 h-4 text-cyan-700 shrink-0" />
          <span className="flex-1 text-xs font-bold text-cyan-900">Dua lapisan autentikasi</span>
          <span className="text-[10px] font-semibold text-cyan-800">{showAuthInfo ? 'Tutup' : 'Detail'}</span>
          <ChevronRight className={showAuthInfo ? "w-4 h-4 text-cyan-700 rotate-90" : "w-4 h-4 text-cyan-700"} />
        </button>
        {showAuthInfo && <div className="px-3.5 pb-3 space-y-1.5">
          <p className="text-[11px] text-cyan-900/85 leading-relaxed">
            <strong>Supabase</strong> memverifikasi identitas operator (login email/password) dan membuka akses Agent AI.
            <strong> PIN lokal</strong> hanya mengunci perangkat ini — tidak dipakai untuk server, spreadsheet, atau AI.
            API Secret terpisah untuk koneksi Apps Script.
          </p>
          <p className="text-[10px] text-cyan-800/75">
            Sesi aktif: {isSupabaseSession ? 'Supabase (email terverifikasi)' : 'Lokal (kompatibilitas PWA lama)'}
          </p>
        </div>}
      </div>

      <div className="card settings-theme-card p-3 space-y-2">
        <div className="flex items-center gap-2">
          <span className="settings-theme-icon w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-violet-50 text-violet-600">
            <Palette className="w-4.5 h-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-800">Mode Tampilan</p>
            <p className="text-[11px] text-slate-400 truncate">Aktif: {meta?.label || 'Soft Light'}</p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {themes.map((t) => {
            const Icon = THEME_ICONS[t.id] || Sun;
            const active = theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTheme(t.id)}
                className={`theme-picker-btn flex flex-col items-center gap-1.5 rounded-xl px-2 py-3 border transition-all active:scale-[0.97] ${
                  active
                    ? 'is-active border-blue-600 bg-blue-50 shadow-sm ring-2 ring-blue-500/30'
                    : 'border-slate-200 bg-slate-50/80 hover:border-slate-300'
                }`}
                aria-pressed={active}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-blue-700' : 'text-slate-500'}`} />
                <span className={`text-[10px] font-bold leading-tight text-center ${active ? 'text-blue-800' : 'text-slate-600'}`}>
                  {t.short}
                </span>

              </button>
            );
          })}
        </div>
        <p className="text-[10px] text-slate-400 leading-relaxed">
          Arctic Professional · Deep Ocean · Graphite Titanium — tersimpan di perangkat.
        </p>
      </div>

      <div className="settings-menu-list">
        <MenuRow icon={User} iconBg="bg-blue-50 text-blue-600" title="Profil Saya"  onClick={() => setPanel(panel === 'profile' ? null : 'profile')} />
        <MenuRow icon={Link2} iconBg="bg-cyan-50 text-cyan-700" title="Koneksi Google Sheets" subtitle={connSubtitle}
          onClick={() => setPanel(panel === 'koneksi' ? null : 'koneksi')}
          right={connStatus === 'ok' ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : connStatus === 'fail' ? <XCircle className="w-5 h-5 text-red-500" /> : <ChevronRight className="w-4 h-4 text-slate-300" />} />
        <MenuRow icon={KeyRound} iconBg="bg-amber-50 text-amber-700" title="PIN Perangkat (Lokal)"  onClick={() => setPanel(panel === 'pin' ? null : 'pin')} />
        <MenuRow icon={SettingsIcon} iconBg="bg-slate-100 text-slate-600" title="Tentang Aplikasi"  onClick={() => setPanel(panel === 'about' ? null : 'about')} />
      </div>

      {panel === 'profile' && (
        <div className="section-card settings-profile-editor p-4 space-y-3">
          <div className="flex items-center gap-3">
            <Avatar name={username} photo={photoPreview || user?.photo} size="lg" />
            <div className="flex-1 min-w-0">
              <p className="text-[11px] text-slate-500 mb-1.5">Foto profil (dikompresi otomatis, disimpan di perangkat)</p>
              <label className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-50 text-cyan-700 text-xs font-semibold border border-cyan-200 cursor-pointer ${photoBusy ? 'opacity-60 pointer-events-none' : ''}`}>
                {photoBusy ? 'Memproses…' : 'Ganti foto'}
                <input type="file" accept="image/*" className="hidden" onChange={handlePhotoPick} disabled={photoBusy} />
              </label>
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-600 mb-1">Nama tampilan</p>
            <input value={username} onChange={(e) => setUsername(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm" placeholder="Nama" />
          </div>
          <button type="button" onClick={handleSaveProfile} disabled={photoBusy} className="w-full py-2.5 rounded-xl bg-cyan-700 text-white text-sm font-semibold disabled:opacity-50">Simpan Profil</button>
          {profileMsg && <p className="text-xs text-emerald-600">{profileMsg}</p>}
        </div>
      )}

      {panel === 'koneksi' && (
        <div className="section-card p-4 space-y-3">
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 space-y-2">
            <p className="text-xs font-bold text-blue-900">Target Spreadsheet · Desember 2026</p>
            <div className="space-y-1">
              <a href={DECEMBER_FRONT_SHEET.url} target="_blank" rel="noopener noreferrer" className="block text-xs font-semibold text-blue-800 underline underline-offset-2">{DECEMBER_FRONT_SHEET.title}</a>
              <p className="text-[10px] font-mono text-blue-800 break-all">ID: {DECEMBER_FRONT_SHEET.id}</p>
            </div>
            <div className="border-t border-blue-200 pt-2 space-y-1">
              <a href={DECEMBER_BACK_SHEET.url} target="_blank" rel="noopener noreferrer" className="block text-xs font-semibold text-blue-800 underline underline-offset-2">{DECEMBER_BACK_SHEET.title}</a>
              <p className="text-[10px] font-mono text-blue-800 break-all">ID: {DECEMBER_BACK_SHEET.id}</p>
            </div>
            <p className="text-[10px] leading-relaxed text-blue-900/80">ID target ini adalah konfigurasi periode Desember. URL Apps Script dan credential koneksi tetap berbeda; verifikasi metadata backend sebelum transaksi.</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-600 mb-1">URL Web App Apps Script</p>
            <input value={apiUrl} onChange={(e) => setApiUrlState(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono" placeholder="https://script.google.com/.../exec" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-600 mb-1">API Secret</p>
            <div className="flex gap-2">
              <input
                type={showSecret ? 'text' : 'password'}
                value={apiSecret}
                onChange={(e) => setApiSecretState(e.target.value)}
                className="min-w-0 flex-1 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono"
                placeholder="Secret dari Script Properties"
                autoComplete="off"
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                aria-pressed={showSecret}
                aria-label={showSecret ? 'Sembunyikan secret' : 'Tampilkan secret'}
                className="shrink-0 w-11 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-600 active:scale-95"
              >
                {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={handleSaveUrl} className="flex-1 py-2.5 rounded-xl bg-slate-800 text-white text-sm font-semibold">Simpan</button>
            <button type="button" onClick={handleTestConnection} className="flex-1 py-2.5 rounded-xl bg-cyan-700 text-white text-sm font-semibold">Uji Koneksi</button>
          </div>
          {connMessage && <p className={`text-xs ${connStatus === 'ok' ? 'text-emerald-600' : connStatus === 'fail' ? 'text-red-600' : 'text-slate-500'}`}>{connMessage}</p>}
          {pendingCount > 0 && (
            <button type="button" onClick={() => onNavigate?.('sync')} className="w-full py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold">
              Sinkronisasi tertunda: {pendingCount} item
            </button>
          )}
        </div>
      )}

      {panel === 'pin' && (
        <div className="section-card p-4 space-y-3">
          <input type="password" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm" placeholder="PIN baru (4–6 digit)" />
          <input type="password" inputMode="numeric" value={confirmPin} onChange={(e) => setConfirmPin(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm" placeholder="Konfirmasi PIN" />
          <button type="button" onClick={handleChangePin} className="w-full py-2.5 rounded-xl bg-cyan-700 text-white text-sm font-semibold">Ubah PIN</button>
          {pinMsg && <p className="text-xs text-emerald-600">{pinMsg}</p>}
        </div>
      )}

      {panel === 'about' && (
        <div className="info-box p-4 text-[11px] leading-relaxed space-y-2">
          <p className="font-semibold text-slate-700">GudangAI RUDY</p>
          <p>Cold Storage Nasi Goreng 69 · CV & PT</p>
          <p>Frontend PWA · Backend Google Apps Script V6.6.5+BULK-STABLE</p>
          <p>3 mode tampilan: Arctic Professional · Deep Ocean · Graphite Titanium</p>
          <div className="flex items-center gap-1.5 pt-1 border-t border-slate-200/80">
            <Mail className="w-3.5 h-3.5 text-cyan-700 shrink-0" />
            <a className="text-cyan-700 hover:underline font-medium" href="mailto:rudivirawan69@gmail.com">
              rudivirawan69@gmail.com
            </a>
          </div>
        </div>
      )}

      <div className="settings-menu-list settings-menu-logout">
        <MenuRow icon={LogOut} iconBg="bg-red-50 text-red-600" title="Keluar"  onClick={() => setShowLogout(true)} danger />
      </div>

      {showLogout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3 shadow-xl">
            <p className="font-semibold text-slate-800">Keluar dari aplikasi?</p>
            <p className="text-xs text-slate-500">Anda perlu masuk kembali dengan metode autentikasi yang aktif.</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setShowLogout(false)} className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-semibold">Batal</button>
              <button type="button" onClick={() => { setShowLogout(false); logout(); }} className="flex-1 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold">Keluar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
