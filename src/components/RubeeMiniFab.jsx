import React from 'react';
import './RubeeMiniFab.css';

export default function RubeeMiniFab({ onClick, label = 'Buka Rubee Voice AI' }) {
  return <button type="button" className="rubee-mini-fab" onClick={onClick} aria-label={label} title={label}>
    <svg viewBox="0 0 48 48" width="28" height="28" aria-hidden="true"><defs><linearGradient id="rubeeFab" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#42e5d2"/><stop offset="1" stopColor="#087b82"/></linearGradient></defs><rect x="7" y="6" width="34" height="36" rx="13" fill="url(#rubeeFab)"/><rect x="12" y="16" width="24" height="13" rx="6.5" fill="#052b35"/><circle cx="19" cy="22.5" r="2" fill="#a4fff2"/><circle cx="29" cy="22.5" r="2" fill="#a4fff2"/><path d="M24 6V2m-3 0h6" stroke="#2dd4bf" strokeWidth="2" strokeLinecap="round"/><path d="M17 34h14" stroke="#bafff5" strokeWidth="2" strokeLinecap="round"/></svg>
  </button>;
}
