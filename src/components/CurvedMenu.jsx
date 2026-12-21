import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard, Package, PackagePlus, ClipboardList, BrainCircuit,
  Clock3, RefreshCw, Bell, Settings, Menu, X, ArrowLeftRight,
} from 'lucide-react';
import { FloatingBouncyButton } from './TriangleStatusStage';
import './curved-menu.css';

const DESTINATIONS = [
  { id: 'dashboard', label: 'Beranda', Icon: LayoutDashboard },
  { id: 'stok', label: 'Stok', Icon: Package },
  { id: 'input', label: 'Input', Icon: PackagePlus },
  { id: 'po', label: 'PO', Icon: ClipboardList },
  { id: 'ai', label: 'Agent Rubee AI', Icon: BrainCircuit },
  { id: 'riwayat', label: 'Riwayat', Icon: Clock3 },
  { id: 'mutasi', label: 'Mutasi', Icon: ArrowLeftRight },
  { id: 'sync', label: 'Sinkronisasi', Icon: RefreshCw },
  { id: 'notifications', label: 'Notifikasi', Icon: Bell },
  { id: 'settings', label: 'Pengaturan', Icon: Settings },
];

export default function CurvedMenu({
  open: controlledOpen,
  activeId,
  pendingCount = 0,
  unreadNotifications = 0,
  onNavigate,
  onOpenChange,
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [desktopMode, setDesktopMode] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1100px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1100px)');
    const sync = () => setDesktopMode(query.matches);
    sync();
    query.addEventListener?.('change', sync);
    return () => query.removeEventListener?.('change', sync);
  }, []);
  const open = typeof controlledOpen === 'boolean' ? controlledOpen : internalOpen;
  const panelOpen = desktopMode || open;
  const setOpen = (nextValue) => {
    const nextOpen = typeof nextValue === 'function' ? nextValue(open) : nextValue;
    if (typeof controlledOpen !== 'boolean') setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
  };
  const [launcherX, setLauncherX] = useState(null);
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const choose = (id) => {
    setOpen(false);
    onNavigate?.(id);
  };

  const panelSide = launcherX !== null && launcherX < window.innerWidth / 2 ? 'curved-menu__panel--left' : 'curved-menu__panel--right';

  return (
    <div className="curved-menu" data-open={panelOpen ? 'true' : 'false'} data-desktop={desktopMode ? 'true' : 'false'}>
      {panelOpen && !desktopMode && <button type="button" className="curved-menu__scrim" aria-label="Tutup navigasi" onClick={() => setOpen(false)} />}
      {panelOpen && (
        <nav id="curved-menu-panel" ref={panelRef} className={`curved-menu__panel ${panelSide}`} aria-label="Navigasi utama">
          <div className="curved-menu__panel-head">
            <span>NAVIGASI</span>
            <button type="button" onClick={() => setOpen(false)} aria-label="Tutup menu"><X size={17} /></button>
          </div>
          <div className="curved-menu__grid">
            {DESTINATIONS.map(({ id, label, Icon }) => {
              const active = activeId === id;
              const badge = id === 'sync' && pendingCount > 0
                ? (pendingCount > 99 ? '99+' : pendingCount)
                : id === 'notifications' && unreadNotifications > 0
                  ? (unreadNotifications > 99 ? '99+' : unreadNotifications)
                  : null;
              return (
                <button
                  key={id}
                  type="button"
                  className={`curved-menu__item${active ? ' is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => choose(id)}
                >
                  <span className="curved-menu__icon"><Icon size={20} strokeWidth={2.2} /></span>
                  <span className="curved-menu__label">{label}</span>
                  {badge !== null && <span className="curved-menu__badge">{badge}</span>}
                </button>
              );
            })}
          </div>
        </nav>
      )}
      <FloatingBouncyButton
        id="curved-menu-launcher"
        className={`curved-menu__launcher gp-menu-physics${open ? ' is-open' : ''}`}
        initialRight={16}
        initialBottom={18}
        ariaExpanded={panelOpen}
        ariaControls="curved-menu-panel"
        ariaLabel={open ? 'Tutup navigasi' : 'Buka navigasi'}
        onPositionChange={(x) => setLauncherX(x)}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <X size={23} /> : <Menu size={23} />}
        <span>{open ? 'TUTUP' : 'MENU'}</span>
        {!open && pendingCount > 0 && <i className="curved-menu__launcher-dot" aria-label={`${pendingCount} antrean tertunda`} />}
      </FloatingBouncyButton>
    </div>
  );
}
