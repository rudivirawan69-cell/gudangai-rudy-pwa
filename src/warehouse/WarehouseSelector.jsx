import React, { useState, useEffect, useCallback } from 'react';
import { ArrowRight, Boxes, Snowflake, ShieldCheck } from 'lucide-react';
import Warehouse3DScene from './Warehouse3DScene';
import './warehouse-selector.css';

/**
 * WarehouseSelector — kartu pemilihan area dengan 3D interaktif (Three.js)
 * + fallback SVG otomatis jika WebGL/Three gagal atau prefer reduced-motion.
 * API onSelect tetap sama → aman untuk WarehouseGate.
 */

function FrontWarehouseArt() {
  return (
    <svg viewBox="0 0 360 190" role="img" aria-label="Ilustrasi gudang utama dan area bongkar muat" className="warehouse-art">
      <defs>
        <linearGradient id="front-roof" x1="0" x2="1"><stop offset="0" stopColor="#0f766e"/><stop offset="1" stopColor="#14b8a6"/></linearGradient>
        <linearGradient id="front-wall" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f8fafc"/><stop offset="1" stopColor="#dbeafe"/></linearGradient>
      </defs>
      <ellipse cx="180" cy="166" rx="146" ry="13" fill="#0f766e" opacity=".12"/>
      <path d="M45 74 178 22l137 52v87H45z" fill="url(#front-wall)" stroke="#94a3b8" strokeWidth="2"/>
      <path d="M34 75 178 15l148 60-13 12-135-53L47 87z" fill="url(#front-roof)"/>
      <path d="M80 91h92v70H80z" fill="#0f766e" opacity=".12"/>
      <path d="M91 100h72v61H91z" fill="#164e63"/>
      <path d="M101 108h52v53h-52z" fill="#0f766e"/>
      <path d="M105 115h44M105 125h44M105 135h44M105 145h44" stroke="#99f6e4" strokeWidth="3" opacity=".8"/>
      <path d="M196 94h91v67h-91z" fill="#cbd5e1"/>
      <path d="M205 103h73v58h-73z" fill="#e2e8f0"/>
      <path d="M216 110h51v51h-51z" fill="#0f766e" opacity=".14"/>
      <path d="M62 161h250" stroke="#64748b" strokeWidth="3" strokeLinecap="round"/>
      <g fill="#b45309" stroke="#92400e" strokeWidth="1.5">
        <path d="M118 145h26v16h-26zM114 135h30v10h-30z"/>
        <path d="M151 145h25v16h-25zM148 136h29v9h-29z"/>
      </g>
      <g stroke="#0f766e" strokeWidth="4" strokeLinecap="round" fill="none">
        <path d="M188 157v-22h18v22M183 157h30M198 135v-12"/>
      </g>
      <circle cx="191" cy="161" r="5" fill="#334155"/><circle cx="207" cy="161" r="5" fill="#334155"/>
      <path d="M63 88v-8M304 89v-8" stroke="#fff" strokeWidth="3" opacity=".8"/>
    </svg>
  );
}

function BackWarehouseArt() {
  return (
    <svg viewBox="0 0 360 190" role="img" aria-label="Ilustrasi ruang cold storage dengan rak penyimpanan" className="warehouse-art">
      <defs>
        <linearGradient id="back-wall" x1="0" x2="1"><stop offset="0" stopColor="#eff6ff"/><stop offset="1" stopColor="#dbeafe"/></linearGradient>
        <linearGradient id="back-roof" x1="0" x2="1"><stop offset="0" stopColor="#1d4ed8"/><stop offset="1" stopColor="#38bdf8"/></linearGradient>
      </defs>
      <ellipse cx="180" cy="166" rx="146" ry="13" fill="#1d4ed8" opacity=".12"/>
      <path d="M42 68 178 19l140 49v98H42z" fill="url(#back-wall)" stroke="#93c5fd" strokeWidth="2"/>
      <path d="M32 69 178 12l157 57-17 9-140-50L47 80z" fill="url(#back-roof)"/>
      <path d="M66 88h106v73H66z" fill="#bfdbfe"/>
      <path d="M76 97h86v64H76z" fill="#eff6ff" stroke="#60a5fa" strokeWidth="2"/>
      <path d="M91 97v64M148 97v64M76 119h86M76 141h86" stroke="#60a5fa" strokeWidth="2"/>
      <g fill="#2563eb" opacity=".9">
        <path d="M88 108h18v10H88zM116 108h22v10h-22zM88 130h18v10H88zM116 130h22v10h-22z"/>
      </g>
      <path d="M198 92h93v69h-93z" fill="#1e40af" opacity=".1" stroke="#60a5fa" strokeWidth="2"/>
      <path d="M208 101h74M208 124h74M208 147h74M218 92v69M273 92v69" stroke="#2563eb" strokeWidth="3"/>
      <g fill="#60a5fa" stroke="#1d4ed8" strokeWidth="1.5">
        <path d="M224 111h18v12h-18zM248 111h18v12h-18zM224 134h18v12h-18zM248 134h18v12h-18z"/>
      </g>
      <g transform="translate(294 38)" stroke="#0284c7" strokeWidth="3" strokeLinecap="round">
        <path d="M0 0v25M-11 6 11 19M11 6-11 19M-12 12h24"/>
        <path d="m-4 -4 4 4 4-4M-4 29l4-4 4 4"/>
      </g>
      <path d="M54 161h260" stroke="#64748b" strokeWidth="3" strokeLinecap="round"/>
    </svg>
  );
}

function WarehouseCard({ title, description, accent, children, onClick, disabled = false, badge }) {
  return (
    <button
      type="button"
      className={`warehouse-choice warehouse-choice--${accent}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={`Masuk ke ${title}`}
    >
      <span
        className="warehouse-choice__art relative"
        onClickCapture={(event) => {
          const canvas = event.currentTarget.querySelector('canvas');
          if (canvas?.dataset?.dragged === 'true') {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        {children}
        {badge && (
          <span className="pointer-events-none absolute top-2.5 right-3 z-10 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/85 border border-slate-200/80 shadow-sm">
            <span className={`w-1.5 h-1.5 rounded-full ${accent === 'front' ? 'bg-teal-500' : 'bg-blue-600'} animate-pulse`} />
            <span className={`text-[9px] font-semibold ${accent === 'front' ? 'text-teal-800' : 'text-blue-800'}`}>
              {badge}
            </span>
          </span>
        )}
      </span>
      <span className="warehouse-choice__content">
        <span className="warehouse-choice__eyebrow">AREA OPERASIONAL</span>
        <span className="warehouse-choice__title">{title}</span>
        <span className="warehouse-choice__description">{description}</span>
        <span className="warehouse-choice__action">
          Masuk ke area <ArrowRight size={17} aria-hidden="true" />
        </span>
      </span>
    </button>
  );
}

function usePrefer3D() {
  const [prefer3D, setPrefer3D] = useState(true);

  useEffect(() => {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setPrefer3D(false);
        return;
      }
      const cores = navigator.hardwareConcurrency || 4;
      const mem = navigator.deviceMemory || 4;
      if (cores < 4 || mem < 3) {
        setPrefer3D(false);
      }
    } catch (_) {}
  }, []);

  return prefer3D;
}

export default function WarehouseSelector({ onSelect }) {
  const deviceSupports3D = usePrefer3D();
  const [forceSvgFallback, setForceSvgFallback] = useState(false);
  const prefer3D = deviceSupports3D && !forceSvgFallback;
  const useSvgFallback = useCallback(() => setForceSvgFallback(true), []);

  return (
    <main className="warehouse-selector">
      <section className="warehouse-selector__intro">
        <div className="warehouse-selector__brand-mark">
          <Boxes size={22} aria-hidden="true" />
        </div>
        <p className="warehouse-selector__eyebrow">GUDANG69_PRODIS</p>
        <h1>Pilih area gudang</h1>
        <p className="warehouse-selector__lead">
          Pilih ruang kerja sesuai aktivitas operasional yang akan Anda kelola.
        </p>
      </section>

      <section className="warehouse-selector__grid" aria-label="Pilihan area gudang">
        <WarehouseCard
          title="Gudang Depan"
          description="Gudang utama · penerimaan dan distribusi barang dengan database terisolasi"
          accent="front"
          badge={prefer3D ? '3D • Geser' : null}
          onClick={() => onSelect('front')}
        >
          {prefer3D ? (
            <Warehouse3DScene type="front" className="w-full h-full min-h-[148px]" onFallback={useSvgFallback} />
          ) : (
            <FrontWarehouseArt />
          )}
        </WarehouseCard>

        <WarehouseCard
          title="Gudang Belakang"
          description="Cold storage · penyimpanan dan pengelolaan stok dingin dengan database terisolasi"
          accent="back"
          badge={prefer3D ? '3D • Geser' : null}
          onClick={() => onSelect('back')}
        >
          {prefer3D ? (
            <Warehouse3DScene type="back" className="w-full h-full min-h-[148px]" onFallback={useSvgFallback} />
          ) : (
            <BackWarehouseArt />
          )}
        </WarehouseCard>
      </section>

      <p className="warehouse-selector__privacy">
        <ShieldCheck size={16} aria-hidden="true" /> Akses dan data setiap gudang tetap terpisah.
      </p>
    </main>
  );
}

export function BackWarehouseUnavailable({ onBack, pageTitle = 'Beranda' }) {
  return (
    <div className="back-warehouse-shell">
      <header className="back-warehouse-header">
        <div className="back-warehouse-header__identity">
          <span className="back-warehouse-header__icon">
            <Snowflake size={22} aria-hidden="true" />
          </span>
          <span>
            <strong>GUDANG BELAKANG</strong>
            <small>{pageTitle}</small>
          </span>
        </div>
        <span className="back-warehouse-header__status">Belum terhubung</span>
      </header>
      <main className="back-warehouse-unavailable">
        <div className="back-warehouse-unavailable__icon">
          <Snowflake size={34} aria-hidden="true" />
        </div>
        <p className="warehouse-selector__eyebrow">AREA COLD STORAGE</p>
        <h1>Gudang Belakang</h1>
        <p>
          Antarmuka Gudang Belakang sudah dipisahkan dari Gudang Depan. Koneksi data belum tersedia pada versi aplikasi ini, sehingga informasi stok dan transaksi belum ditampilkan.
        </p>
        <button type="button" onClick={onBack}>
          Kembali ke pilihan gudang <ArrowRight size={17} aria-hidden="true" />
        </button>
      </main>
    </div>
  );
}
