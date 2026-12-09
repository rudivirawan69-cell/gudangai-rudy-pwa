import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

const DISMISSED_KEY = 'gudangai_install_dismissed';

function isIOSDevice() {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandaloneDisplay() {
  return Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches) ||
    navigator.standalone === true;
}

export default function InstallButton() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(DISMISSED_KEY) === '1'; } catch (_) { return false; }
  });
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    const displayMode = window.matchMedia?.('(display-mode: standalone)');
    const syncStandalone = () => setIsStandalone(isStandaloneDisplay());
    const onBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
    };
    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    setIsIOS(isIOSDevice());
    syncStandalone();
    displayMode?.addEventListener?.('change', syncStandalone);
    if (!isStandaloneDisplay()) {
      window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    }
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      displayMode?.removeEventListener?.('change', syncStandalone);
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) {
      if (isIOS && !isStandalone) setShowIOSGuide(true);
      return;
    }
    const promptEvent = deferredPrompt;
    try {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    } catch (_) {
      // The browser may revoke an install prompt before the user accepts it.
    } finally {
      setDeferredPrompt(null);
    }
  };

  const dismiss = () => {
    try { localStorage.setItem(DISMISSED_KEY, '1'); } catch (_) {}
    setDismissed(true);
    setDeferredPrompt(null);
  };

  if (dismissed || isStandalone || (!deferredPrompt && !isIOS)) return null;

  return (
    <>
      <div className="fixed right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[110]">
        <div className="flex items-center gap-1.5 rounded-full border border-cyan-600/25 bg-[var(--bg-elevated,#fff)]/95 p-1.5 shadow-lg backdrop-blur-md">
          <button type="button" onClick={install} className="inline-flex min-h-9 items-center gap-2 rounded-full bg-[#0f9f9a] px-3 text-[11px] font-extrabold text-white active:scale-95" aria-label={deferredPrompt ? 'Pasang aplikasi GudangAI' : 'Cara memasang GudangAI'}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {deferredPrompt ? 'Install App' : 'Cara pasang'}
          </button>
          <button type="button" onClick={dismiss} className="grid h-8 w-8 place-items-center rounded-full text-[var(--text-muted,#64748b)]" aria-label="Tutup tombol instal">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      {showIOSGuide && (
        <div className="fixed inset-0 z-[140] grid place-items-center bg-slate-950/55 px-5 py-8 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowIOSGuide(false); }}>
          <section className="w-full max-w-sm rounded-2xl border border-[var(--border,#dbe4ec)] bg-[var(--bg-elevated,#fff)] p-5 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="ios-install-title">
            <h2 id="ios-install-title" className="text-base font-extrabold text-[var(--text-main,#10232b)]">Tambahkan GudangAI ke Home Screen</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-[var(--text-muted,#64748b)]">
              <li>Ketuk tombol <strong>Bagikan (Share)</strong> di Safari.</li>
              <li>Pilih <strong>Add to Home Screen</strong> atau <strong>Tambahkan ke Layar Utama</strong>.</li>
              <li>Ketuk <strong>Add</strong> atau <strong>Tambah</strong> untuk menyelesaikan.</li>
            </ol>
            <button type="button" onClick={() => setShowIOSGuide(false)} className="mt-5 min-h-11 w-full rounded-xl bg-[var(--accent,#0e7490)] px-4 text-sm font-bold text-white">Mengerti</button>
          </section>
        </div>
      )}
    </>
  );
}
