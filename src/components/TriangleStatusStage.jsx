import React, { useCallback, useEffect, useRef } from 'react';

const STORAGE_KEY = 'gudang69_triangle_positions_v1';
const CARD_IDS = ['ops', 'divisi', 'po'];
const DRAG_THRESHOLD_PX = 5;

export function TriangleStatusStage({
  opsCard,
  divisiCard,
  poCard,
  onCardClick,
  resetSignal = 0,
}) {
  const stageRef = useRef(null);
  const cardRefs = useRef({});
  const dragRefs = useRef({});
  const polygonRefs = useRef({});

  const updateLines = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const centers = CARD_IDS.map((id) => {
      const el = cardRefs.current[id];
      return el ? { x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2 } : null;
    });
    if (centers.some((point) => !point)) return;
    const points = centers.map((point) => `${point.x},${point.y}`).join(' ');
    polygonRefs.current.base?.setAttribute('points', points);
    polygonRefs.current.gold?.setAttribute('points', points);
    polygonRefs.current.cyan?.setAttribute('points', points);
    const cx = centers.reduce((sum, point) => sum + point.x, 0) / 3;
    const cy = centers.reduce((sum, point) => sum + point.y, 0) / 3;
    polygonRefs.current.inner?.setAttribute('points', centers.map((point) => `${cx + (point.x - cx) * .78},${cy + (point.y - cy) * .78}`).join(' '));
  }, []);

  const clampPosition = useCallback((el, left, top) => {
    const stage = stageRef.current;
    if (!stage || !el) return { left, top };
    return {
      left: Math.max(0, Math.min(left, stage.clientWidth - el.offsetWidth)),
      top: Math.max(0, Math.min(top, stage.clientHeight - el.offsetHeight)),
    };
  }, []);

  const savePositions = useCallback(() => {
    try {
      const positions = {};
      CARD_IDS.forEach((id) => {
        const el = cardRefs.current[id];
        if (el) positions[id] = { left: el.offsetLeft, top: el.offsetTop };
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(positions));
    } catch (_) {}
  }, []);

  const applyDefaultPositions = useCallback((clearSaved = false) => {
    const stage = stageRef.current;
    const [ops, divisi, po] = CARD_IDS.map((id) => cardRefs.current[id]);
    if (!stage || !ops || !divisi || !po) return;
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const pad = Math.max(10, Math.min(18, Math.round(width * .04)));
    ops.style.left = `${Math.max(0, (width - ops.offsetWidth) / 2)}px`;
    ops.style.top = '16px';
    divisi.style.left = `${pad}px`;
    divisi.style.top = `${Math.max(0, height - divisi.offsetHeight - 22)}px`;
    po.style.left = `${Math.max(0, width - po.offsetWidth - pad)}px`;
    po.style.top = `${Math.max(0, height - po.offsetHeight - 22)}px`;
    updateLines();
    if (clearSaved) {
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    }
  }, [updateLines]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    let restored = false;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && CARD_IDS.every((id) => saved[id] && Number.isFinite(saved[id].left) && Number.isFinite(saved[id].top))) {
        CARD_IDS.forEach((id) => {
          const el = cardRefs.current[id];
          const pos = clampPosition(el, saved[id].left, saved[id].top);
          if (el) { el.style.left = `${pos.left}px`; el.style.top = `${pos.top}px`; }
        });
        restored = true;
      }
    } catch (_) {}
    if (!restored) applyDefaultPositions();
    else updateLines();
    const observer = new ResizeObserver(() => {
      CARD_IDS.forEach((id) => {
        const el = cardRefs.current[id];
        if (!el) return;
        const pos = clampPosition(el, el.offsetLeft, el.offsetTop);
        el.style.left = `${pos.left}px`;
        el.style.top = `${pos.top}px`;
      });
      updateLines();
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [applyDefaultPositions, clampPosition, updateLines]);

  useEffect(() => {
    if (resetSignal > 0) applyDefaultPositions(true);
  }, [resetSignal, applyDefaultPositions]);

  const pointerDown = (id, event) => {
    if (event.button !== undefined && event.button !== 0) return;
    const el = cardRefs.current[id];
    if (!el) return;
    el.setPointerCapture?.(event.pointerId);
    dragRefs.current[id] = {
      pointerId: event.pointerId, active: true, moved: false,
      startX: event.clientX, startY: event.clientY,
      left: el.offsetLeft, top: el.offsetTop,
    };
    el.classList.add('dragging');
  };

  const pointerMove = (id, event) => {
    const drag = dragRefs.current[id];
    const el = cardRefs.current[id];
    if (!drag?.active || drag.pointerId !== event.pointerId || !el) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) > DRAG_THRESHOLD_PX || Math.abs(dy) > DRAG_THRESHOLD_PX) drag.moved = true;
    const pos = clampPosition(el, drag.left + dx, drag.top + dy);
    el.style.left = `${pos.left}px`;
    el.style.top = `${pos.top}px`;
    updateLines();
  };

  const pointerUp = (id, event) => {
    const drag = dragRefs.current[id];
    const el = cardRefs.current[id];
    if (!drag?.active || drag.pointerId !== event.pointerId) return;
    el?.releasePointerCapture?.(event.pointerId);
    el?.classList.remove('dragging');
    drag.active = false;
    if (drag.moved) savePositions();
    else onCardClick?.(id);
  };

  const renderCard = (id, className, data, badgeClass) => (
    <button
      key={id}
      ref={(node) => { cardRefs.current[id] = node; }}
      type="button"
      className={`gp-status-card ${className}`}
      data-card-id={id}
      onPointerDown={(event) => pointerDown(id, event)}
      onPointerMove={(event) => pointerMove(id, event)}
      onPointerUp={(event) => pointerUp(id, event)}
      onPointerCancel={(event) => {
        const drag = dragRefs.current[id];
        if (!drag || drag.pointerId !== event.pointerId) return;
        drag.active = false;
        cardRefs.current[id]?.classList.remove('dragging');
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onCardClick?.(id);
        }
      }}
      aria-label={`${data.title}: ${data.badge}. Geser untuk memindahkan, ketuk untuk detail.`}
    >
      <span className="gp-status-icon" aria-hidden="true">{data.icon}</span>
      <span className="gp-status-title">{data.title}</span>
      <span className={`gp-status-badge ${badgeClass}`}><i />{data.badge}</span>
    </button>
  );

  return (
    <section className="gp-triangle-stage" id="triangle-stage" ref={stageRef} aria-label="Ringkasan status operasional">
      <svg className="gp-triangle-svg" aria-hidden="true">
        <defs>
          <linearGradient id="gpGoldGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--gp-gold-1)" />
            <stop offset="50%" stopColor="var(--gp-gold-2)" />
            <stop offset="100%" stopColor="var(--gp-gold-3)" />
          </linearGradient>
          <linearGradient id="gpCyanGradient" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="var(--gp-cyan-1)" />
            <stop offset="50%" stopColor="var(--gp-cyan-2)" />
            <stop offset="100%" stopColor="var(--gp-cyan-3)" />
          </linearGradient>
        </defs>
        <polygon ref={(node) => { polygonRefs.current.base = node; }} className="gp-triangle-base-line" points="" />
        <polygon ref={(node) => { polygonRefs.current.inner = node; }} className="gp-triangle-3d-inner" points="" />
        <polygon ref={(node) => { polygonRefs.current.gold = node; }} className="gp-triangle-glow-gold" stroke="url(#gpGoldGradient)" points="" />
        <polygon ref={(node) => { polygonRefs.current.cyan = node; }} className="gp-triangle-glow-cyan" stroke="url(#gpCyanGradient)" points="" />
      </svg>
      {renderCard('ops', 'gp-card-ops', opsCard, 'gp-badge-ok')}
      {renderCard('divisi', 'gp-card-side gp-card-divisi', divisiCard, 'gp-badge-divisi')}
      {renderCard('po', 'gp-card-side gp-card-po', poCard, 'gp-badge-po')}
    </section>
  );
}

export function FloatingBouncyButton({
  id, className = '', initialRight = 16, initialBottom = 22,
  onClick, onPositionChange, ariaLabel, ariaExpanded, ariaControls, children,
}) {
  const buttonRef = useRef(null);
  const physicsRef = useRef({ x: 0, y: 0, vx: 0, vy: 0, dragging: false, moved: false, pointerId: null, raf: 0, lastX: 0, lastY: 0, lastTime: 0, startX: 0, startY: 0 });

  const getBounds = useCallback(() => {
    const el = buttonRef.current;
    const viewport = window.visualViewport;
    const width = viewport?.width ?? window.innerWidth;
    const height = viewport?.height ?? window.innerHeight;
    const topOffset = viewport?.offsetTop ?? 0;
    const leftOffset = viewport?.offsetLeft ?? 0;
    const safe = el ? window.getComputedStyle(el) : null;
    const inset = (name) => Math.max(0, Number.parseFloat(safe?.getPropertyValue(name)) || 0);
    const safeTop = inset('--floating-safe-top');
    const safeRight = inset('--floating-safe-right');
    const safeBottom = inset('--floating-safe-bottom');
    const safeLeft = inset('--floating-safe-left');
    return {
      minX: leftOffset + Math.max(8, safeLeft),
      minY: topOffset + Math.max(12, safeTop),
      maxX: leftOffset + Math.max(8, width - (el?.offsetWidth || 0) - Math.max(8, safeRight)),
      maxY: topOffset + Math.max(12, height - (el?.offsetHeight || 0) - Math.max(12, safeBottom)),
    };
  }, []);

  const setPosition = useCallback((x, y) => {
    const el = buttonRef.current;
    if (!el) return;
    const bounds = getBounds();
    const nextX = Math.max(bounds.minX, Math.min(x, bounds.maxX));
    const nextY = Math.max(bounds.minY, Math.min(y, bounds.maxY));
    physicsRef.current.x = nextX;
    physicsRef.current.y = nextY;
    el.style.left = `${nextX}px`;
    el.style.top = `${nextY}px`;
  }, [getBounds]);

  const stopMotion = useCallback(() => {
    const s = physicsRef.current;
    if (s.raf) cancelAnimationFrame(s.raf);
    s.raf = 0;
  }, []);

  const animate = useCallback(() => {
    const el = buttonRef.current;
    const s = physicsRef.current;
    if (!el || s.dragging) return;
    const bounds = getBounds();
    s.vx = Math.max(-28, Math.min(28, s.vx * .94));
    s.vy = Math.max(-28, Math.min(28, s.vy * .94));
    s.x += s.vx;
    s.y += s.vy;
    if (s.x < bounds.minX || s.x > bounds.maxX) { s.x = Math.max(bounds.minX, Math.min(s.x, bounds.maxX)); s.vx *= -.72; }
    if (s.y < bounds.minY || s.y > bounds.maxY) { s.y = Math.max(bounds.minY, Math.min(s.y, bounds.maxY)); s.vy *= -.72; }
    el.style.left = `${s.x}px`;
    el.style.top = `${s.y}px`;
    if (Math.abs(s.vx) > .15 || Math.abs(s.vy) > .15) s.raf = requestAnimationFrame(animate);
    else { s.vx = 0; s.vy = 0; s.raf = 0; onPositionChange?.(s.x, s.y); }
  }, [getBounds, onPositionChange]);

  useEffect(() => {
    const el = buttonRef.current;
    if (!el) return undefined;
    const bounds = getBounds();
    setPosition(bounds.maxX - initialRight, bounds.maxY - initialBottom);
    const onResize = () => setPosition(physicsRef.current.x, physicsRef.current.y);
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      stopMotion();
    };
  }, [getBounds, initialRight, initialBottom, setPosition, stopMotion]);

  return (
    <button
      ref={buttonRef} id={id} type="button" aria-label={ariaLabel} aria-expanded={ariaExpanded} aria-controls={ariaControls}
      className={`gp-floating-3d-btn ${className}`}
      onClick={() => {
        const state = physicsRef.current;
        if (state.moved) { state.moved = false; return; }
        onClick?.();
      }}
      onPointerDown={(event) => {
        if (event.button !== undefined && event.button !== 0) return;
        const el = buttonRef.current;
        const s = physicsRef.current;
        stopMotion();
        el?.setPointerCapture?.(event.pointerId);
        s.dragging = true; s.moved = false; s.pointerId = event.pointerId;
        s.startX = s.lastX = event.clientX; s.startY = s.lastY = event.clientY;
        s.lastTime = performance.now(); s.vx = 0; s.vy = 0;
        el?.classList.add('is-dragging');
      }}
      onPointerMove={(event) => {
        const s = physicsRef.current;
        const el = buttonRef.current;
        if (!s.dragging || s.pointerId !== event.pointerId || !el) return;
        const now = performance.now();
        const dt = Math.max(1, now - s.lastTime);
        const dx = event.clientX - s.lastX;
        const dy = event.clientY - s.lastY;
        if (Math.hypot(event.clientX - s.startX, event.clientY - s.startY) > 6) s.moved = true;
        s.vx = Math.max(-28, Math.min(28, dx / dt * 16));
        s.vy = Math.max(-28, Math.min(28, dy / dt * 16));
        s.lastX = event.clientX; s.lastY = event.clientY; s.lastTime = now;
        setPosition(s.x + dx, s.y + dy);
      }}
      onPointerUp={(event) => {
        const s = physicsRef.current;
        if (!s.dragging || s.pointerId !== event.pointerId) return;
        buttonRef.current?.releasePointerCapture?.(event.pointerId);
        buttonRef.current?.classList.remove('is-dragging');
        s.dragging = false; s.pointerId = null;
        if (s.moved) {
          onPositionChange?.(s.x, s.y);
          s.raf = requestAnimationFrame(animate);
          requestAnimationFrame(() => { s.moved = false; });
        }
      }}
      onPointerCancel={(event) => {
        const s = physicsRef.current;
        if (s.pointerId !== event.pointerId) return;
        s.dragging = false; s.pointerId = null;
        buttonRef.current?.classList.remove('is-dragging');
      }}
    >
      {children}
    </button>
  );
}
