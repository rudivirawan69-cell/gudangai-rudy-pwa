import React, { useRef } from 'react';
import { shouldToggleLamp } from './lampState';
import './login-lamp-control.css';

export default function LoginLampControl({ isOn, onToggle }) {
  const pointerStart = useRef(null);
  const suppressClick = useRef(false);

  const handlePointerDown = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    pointerStart.current = { id: event.pointerId, y: event.clientY };
    suppressClick.current = false;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerUp = (event) => {
    const start = pointerStart.current;
    if (!start || (start.id != null && event.pointerId != null && start.id !== event.pointerId)) return;
    pointerStart.current = null;
    if (shouldToggleLamp(start.y, event.clientY)) {
      suppressClick.current = true;
      onToggle?.();
    }
  };

  const handlePointerCancel = () => {
    pointerStart.current = null;
    suppressClick.current = false;
  };

  const handleClick = (event) => {
    if (suppressClick.current && event.detail !== 0) {
      suppressClick.current = false;
      return;
    }
    onToggle?.();
  };

  return (
    <div className={`login-lamp ${isOn ? 'is-on' : 'is-off'}`}>
      <div className="login-lamp__mount" aria-hidden="true" />
      <div className="login-lamp__shade" aria-hidden="true"><span className="login-lamp__bulb" /></div>
      <button
        type="button"
        className="login-lamp__cord-control"
        aria-label={isOn ? 'Matikan lampu' : 'Nyalakan lampu'}
        aria-pressed={isOn}
        onClick={handleClick}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      >
        <span className="login-lamp__cord" aria-hidden="true" />
        <span className="login-lamp__pull" aria-hidden="true" />
        <span className="login-lamp__hint">{isOn ? 'TARIK UNTUK MATIKAN' : 'TARIK UNTUK NYALAKAN'}</span>
      </button>
      <span className="login-lamp__state" role="status" aria-live="polite">{isOn ? 'Lampu menyala' : 'Lampu mati'}</span>
    </div>
  );
}
