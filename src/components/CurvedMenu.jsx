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
  const [launcherY, setLauncherY] = useState(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef(null);
  const movedRef = useRef(false);
  const pointerHandledRef = useRef(false);
  const launcherRef = useRef(null);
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
    const rect = event.currentTarget.getBoundingClientRect();
    const now = performance.now();
    movedRef.current = false;
    pointerHandledRef.current = false;
    dragRef.current = {
      pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      lastX: event.clientX, lastY: event.clientY, lastTime: now,
      x: rect.left, y: rect.top, vx: 0, vy: 0, captured: false,
    };
    setDragging(true);
  };

  const onPointerMove = (event) => {
    const drag = dragRef.current;
    const el = launcherRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !el) return;
    const dx = event.clientX - drag.lastX;
    const dy = event.clientY - drag.lastY;
    if (Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) >= 8) movedRef.current = true;
    if (!movedRef.current) return;
    if (!drag.captured) {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      drag.captured = true;
    }
    const now = performance.now();
    const dt = Math.max(1, now - drag.lastTime);
    const viewport = window.visualViewport;
    const width = viewport?.width ?? window.innerWidth;
    const height = viewport?.height ?? window.innerHeight;
    const offsetX = viewport?.offsetLeft ?? 0;
    const offsetY = viewport?.offsetTop ?? 0;
    drag.x = Math.max(offsetX + 8, Math.min(drag.x + dx, offsetX + width - el.offsetWidth - 8));
    drag.y = Math.max(offsetY + 12, Math.min(drag.y + dy, offsetY + height - el.offsetHeight - 12));
    drag.vx = Math.max(-28, Math.min(28, dx / dt * 16));
    drag.vy = Math.max(-28, Math.min(28, dy / dt * 16));
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.lastTime = now;
    el.style.left = `${drag.x}px`;
    el.style.top = `${drag.y}px`;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
  };

  const onPointerUp = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    // Click activation is handled by onClick for pointer and keyboard parity.
    if (!movedRef.current) return;
    setLauncherX(drag.x);
    setLauncherY(drag.y);
    const animate = () => {
      const el = launcherRef.current;
      if (!el) return;
      const viewport = window.visualViewport;
      const width = viewport?.width ?? window.innerWidth;
      const height = viewport?.height ?? window.innerHeight;
      const offsetX = viewport?.offsetLeft ?? 0;
      const offsetY = viewport?.offsetTop ?? 0;
      const maxX = offsetX + Math.max(8, width - el.offsetWidth - 8);
      const maxY = offsetY + Math.max(12, height - el.offsetHeight - 12);
      drag.vx *= .94;
      drag.vy *= .94;
      drag.x += drag.vx;
      drag.y += drag.vy;
      if (drag.x < offsetX + 8 || drag.x > maxX) { drag.x = Math.max(offsetX + 8, Math.min(drag.x, maxX)); drag.vx *= -.72; }
      if (drag.y < offsetY + 12 || drag.y > maxY) { drag.y = Math.max(offsetY + 12, Math.min(drag.y, maxY)); drag.vy *= -.72; }
      el.style.left = `${drag.x}px`;
      el.style.top = `${drag.y}px`;
      if (Math.abs(drag.vx) > .15 || Math.abs(drag.vy) > .15) requestAnimationFrame(animate);
      else { setLauncherX(drag.x); setLauncherY(drag.y); }
    };
    requestAnimationFrame(animate);
  };

  const choose = (id) => {
    setOpen(false);
    onNavigate?.(id);
  };

  const launcherStyle = launcherX === null
    ? { right: 'max(16px, env(safe-area-inset-right, 0px))' }
    : { left: launcherX, top: launcherY, right: 'auto', bottom: 'auto' };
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
        ref={launcherRef}
        className={`curved-menu__launcher gp-menu-physics${open ? ' is-open' : ''}${dragging ? ' is-dragging' : ''}`}
        style={launcherStyle}
        aria-expanded={panelOpen}
        aria-controls="curved-menu-panel"
        aria-label={open ? 'Tutup navigasi' : 'Buka navigasi'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={(event) => {
          if (event.detail === 0) { setOpen((value) => !value); return; }
          if (pointerHandledRef.current) {
            if (movedRef.current) { event.preventDefault(); movedRef.current = false; }
            return;
          }
          if (movedRef.current) { event.preventDefault(); movedRef.current = false; return; }
          setOpen(true);
        }}
      >
        {open ? <X size={23} /> : <Menu size={23} />}
        <span>{open ? 'TUTUP' : 'MENU'}</span>
        {!open && pendingCount > 0 && <i className="curved-menu__launcher-dot" aria-label={`${pendingCount} antrean tertunda`} />}
      </button>
    </div>
  );
}
