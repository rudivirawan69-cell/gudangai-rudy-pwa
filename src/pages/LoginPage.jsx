import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { isSupabaseConfigured, getSupabaseClient } from '../data/supabaseAuth';
import './login-page.css';
const LoginRobot3D = lazy(() => import('./login/LoginRobot3D'));
import LoginLampControl from './login/LoginLampControl';
import { INITIAL_LAMP_STATE } from './login/lampState';

export default function LoginPage() {
  const { login } = useAuth();
  const [lampOn, setLampOn] = useState(INITIAL_LAMP_STATE);
  const [visualReady, setVisualReady] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resetState, setResetState] = useState('idle');
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetCooldown, setResetCooldown] = useState(0);
  const resetTimerRef = useRef(null);
  const configured = isSupabaseConfigured();

  useEffect(() => {
    // The reveal gate must not depend on requestAnimationFrame: browsers may
    // throttle or pause RAF in backgrounded CI tabs, preventing the lazy stage
    // from mounting at all. A post-commit effect reliably releases the gate.
    setVisualReady(true);
    return () => {
      if (resetTimerRef.current) window.clearInterval(resetTimerRef.current);
    };
  }, []);

  const handleSupabaseSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;
    const normalizedEmail = email.trim();
    if (!normalizedEmail) { setError('Email operator wajib diisi.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) { setError('Format email operator tidak valid.'); return; }
    if (!password) { setError('Password akun wajib diisi.'); return; }
    if (!configured) return;
    setError('');
    setSubmitting(true);
    try {
      await login(normalizedEmail, password);
    } catch (err) {
      setError(err?.message || 'Login Supabase gagal. Periksa akun dan koneksi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    const target = email.trim();
    if (!target) { setResetError('Email wajib diisi untuk mengirim tautan reset.'); return; }
    if (resetState === 'sending' || resetCooldown > 0) return;
    setResetState('sending');
    setResetError('');
    try {
      const supabase = getSupabaseClient();
      const result = await supabase.auth.resetPasswordForEmail(target, {
        redirectTo: window.location.origin,
      });
      if (result?.error) throw result.error;
      setResetState('sent');
      setResetModalOpen(false);
      setResetCooldown(60);
      resetTimerRef.current = window.setInterval(() => {
        setResetCooldown((seconds) => {
          if (seconds <= 1) {
            window.clearInterval(resetTimerRef.current);
            resetTimerRef.current = null;
            return 0;
          }
          return seconds - 1;
        });
      }, 1000);
    } catch (err) {
      setResetState('fail');
      setResetError(err?.message || 'Gagal mengirim email reset.');
    }
  };

  return (
    <main className="ui-page-root login-page">
      <div className="login-page__content">
        <div
          className="login-visual"
          aria-label="Maskot dan lampu interaktif GudangAI"
          style={{ position: 'relative', isolation: 'isolate', contain: 'layout style', minHeight: '164px' }}
        >
          <div
            style={{
              opacity: visualReady ? 1 : 0,
              transition: 'opacity 260ms ease-out',
              width: '100%',
              height: '100%',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            {visualReady ? (
              <Suspense fallback={<div style={{ height: '140px', width: '140px' }} aria-hidden="true" />}>
                <LoginRobot3D lampOn={lampOn} />
              </Suspense>
            ) : (
              <div style={{ height: '140px', width: '140px' }} aria-hidden="true" />
            )}
          </div>
          <LoginLampControl isOn={lampOn} onToggle={() => setLampOn((current) => !current)} />
        </div>
        <header className="login-page__brand">
          <h1>GUDANG69_PRODIS</h1>
          <p className="ui-secondary-copy">Cold Storage Control System</p>
        </header>

        <section className="login-card" aria-labelledby="login-title">
          <p className="login-card__eyebrow">AKSES OPERATOR</p>
          <h2 id="login-title" className="login-card__title">Masuk ke sistem</h2>
          <p className="login-card__description ui-secondary-copy">
            Gunakan akun operasional yang terdaftar untuk melanjutkan ke area gudang.
          </p>

          {!configured && (
            <div className="login-notice login-notice--warning" role="alert">
              Konfigurasi Supabase tidak terdeteksi. Pastikan VITE_SUPABASE_URL dan
              VITE_SUPABASE_PUBLISHABLE_KEY tersedia pada build.
            </div>
          )}

          <form onSubmit={handleSupabaseSubmit} noValidate>
            <label htmlFor="login-email" className="login-field">
              <span className="login-field__label">Email operator</span>
              <span className="login-field__control">
                <Mail className="login-field__icon" aria-hidden="true" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck="false"
                  required
                  disabled={submitting}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="nama@perusahaan.com"
                  className="login-input"
                />
              </span>
            </label>

            <label htmlFor="login-password" className="login-field">
              <span className="login-field__label">Password</span>
              <span className="login-field__control">
                <LockKeyhole className="login-field__icon" aria-hidden="true" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  disabled={submitting}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Masukkan password akun"
                  className="login-input"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  disabled={submitting}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="login-password-toggle"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>

            {error && (
              <p role="alert" className="login-notice login-notice--error">{error}</p>
            )}

            {resetState === 'sent' && (
              <p role="status" className="login-notice login-notice--success">
                Email reset terkirim ke {email.trim()}. Periksa kotak masuk atau folder spam.
              </p>
            )}

            <button
              type="button"
              onClick={() => { setResetError(''); setResetModalOpen(true); }}
              disabled={submitting || !configured || resetState === 'sending' || resetCooldown > 0}
              className="login-reset"
            >
              {resetState === 'sending'
                ? 'Mengirim email…'
                : resetCooldown > 0
                  ? `Kirim ulang dalam ${resetCooldown}s`
                  : 'Lupa password?'}
            </button>

            <button type="submit" disabled={submitting || !configured} className="login-submit">
              {submitting ? (
                <><span className="login-spin" aria-hidden="true">◌</span> Memverifikasi akun…</>
              ) : (
                <>Masuk ke GudangAI <ArrowRight size={17} aria-hidden="true" /></>
              )}
            </button>
          </form>

          <footer className="login-card__footer">
            <ShieldCheck size={14} aria-hidden="true" />
            Akses operator terlindungi
          </footer>
        </section>

        {resetModalOpen && (
          <div className="login-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && resetState !== 'sending') setResetModalOpen(false); }}>
            <section className="login-reset-modal" role="dialog" aria-modal="true" aria-labelledby="reset-modal-title">
              <div className="login-reset-modal__mark"><Mail size={19} aria-hidden="true" /></div>
              <h2 id="reset-modal-title">Atur ulang password</h2>
              <p>Masukkan email operator yang terdaftar. Kami akan mengirimkan tautan pengaturan ulang password ke email operator Anda.</p>
              <label htmlFor="reset-email" className="login-field">
                <span className="login-field__label">Email operator</span>
                <input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="nama@perusahaan.com"
                  className="login-input"
                />
              </label>
              {resetError && <p role="alert" className="login-notice login-notice--error">{resetError}</p>}
              <div className="login-reset-modal__actions">
                <button type="button" onClick={() => setResetModalOpen(false)} disabled={resetState === 'sending'}>Batal</button>
                <button type="button" onClick={handleResetPassword} disabled={!configured || resetState === 'sending' || resetCooldown > 0}>
                  {resetState === 'sending' ? 'Mengirim…' : 'Kirim tautan reset'}
                </button>
              </div>
            </section>
          </div>
        )}

        <p className="login-page__legal">CV Selera Bogatama · Nasi Goreng 69</p>
      </div>
    </main>
  );
}
