import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard, Package, PackagePlus, ClipboardList, BrainCircuit,
  Clock3, RefreshCw, Bell, Settings, Menu, X, ArrowLeftRight,
} from 'lucide-react';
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
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef(null);
  const movedRef = useRef(false);
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const onPointerDown = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    movedRef.current = false;
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: launcherX };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setDragging(true);
  };

  const onPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) < 8) return;
    movedRef.current = true;
    const nextX = Math.min(Math.max(8, event.clientX - 29), Math.max(8, window.innerWidth - 66));
    setLauncherX(nextX);
  };

  const onPointerUp = (event) => {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (!movedRef.current) setOpen((value) => !value);
  };

  const choose = (id) => {
    setOpen(false);
    onNavigate?.(id);
  };

  const launcherStyle = launcherX === null
    ? { right: 'max(16px, env(safe-area-inset-right, 0px))' }
    : { left: launcherX, right: 'auto' };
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
      <button
        type="button"
        className={`curved-menu__launcher${open ? ' is-open' : ''}${dragging ? ' is-dragging' : ''}`}
        style={launcherStyle}
        aria-expanded={panelOpen}
        aria-controls="curved-menu-panel"
        aria-label={open ? 'Tutup navigasi' : 'Buka navigasi'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={(event) => {
          if (event.detail === 0) setOpen((value) => !value);
          if (movedRef.current) { event.preventDefault(); movedRef.current = false; }
        }}
      >
        {open ? <X size={23} /> : <Menu size={23} />}
        <span>{open ? 'TUTUP' : 'MENU'}</span>
        {!open && pendingCount > 0 && <i className="curved-menu__launcher-dot" aria-label={`${pendingCount} antrean tertunda`} />}
      </button>
    </div>
  );
}
