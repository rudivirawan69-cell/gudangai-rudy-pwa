import { useState, useEffect, createContext, useContext, useCallback } from 'react';
import { DEFAULT_PROFILE_PHOTO } from '../data/defaultProfile';
import { isSupabaseConfigured } from '../data/supabaseAuth';
import {
  clearStoredSession,
  readStoredSession,
  restoreSupabaseSession,
  signInWithPassword,
  signOutSupabase,
  refreshSupabaseSession,
} from '../data/supabaseAuth';

const AuthContext = createContext(null);
const PROFILE_KEY = 'gudangai_profile';
const DEFAULT_PIN = '6969';

export { DEFAULT_PROFILE_PHOTO };

function readProfile() {
  try {
    const current = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null');
    if (current && typeof current === 'object') return current;
  } catch (_) { /* ignore */ }

  // Migrate display-only values from the former local PIN profile.
  try {
    const legacy = JSON.parse(localStorage.getItem('gudangai_user') || 'null');
    if (legacy && typeof legacy === 'object') {
      return {
        name: legacy.name || '',
        photo: legacy.photo || '',
      };
    }
  } catch (_) { /* ignore */ }
  return {};
}

function buildAppUser(authUser) {
  if (!authUser?.id) return null;
  const profile = readProfile();
  const emailName = String(authUser.email || '').split('@')[0];
  return {
    id: authUser.id,
    email: authUser.email || '',
    name: profile.name || authUser.user_metadata?.full_name || emailName || 'Operator',
    photo: profile.photo || DEFAULT_PROFILE_PHOTO,
    // Display role only. Server authorization must use verified app_metadata.
    role: authUser.app_metadata?.role || 'operator',
    appMetadata: authUser.app_metadata || {},
  };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState('loading');

  const applySession = useCallback((nextSession, status = 'authenticated') => {
    setSession(nextSession || null);
    setUser(buildAppUser(nextSession?.user));
    setAuthStatus(status);
    try {
      window.dispatchEvent(new CustomEvent('gudangai-supabase-session', {
        detail: { status, hasToken: Boolean(nextSession?.access_token), userId: nextSession?.user?.id || null },
      }));
    } catch (_) { /* ignore */ }
  }, []);

  useEffect(() => {
    let active = true;
    const cached = readStoredSession();
    if (!isSupabaseConfigured()) {
      let localUser = null;
      try { localUser = JSON.parse(localStorage.getItem('gudangai_user') || 'null'); } catch (_) { /* ignore */ }
      if (active && localUser) {
        setUser({
          id: null,
          email: '',
          name: localUser.name || 'Operator',
          photo: localUser.photo || DEFAULT_PROFILE_PHOTO,
          role: 'local_owner',
          appMetadata: {},
        });
        setAuthStatus('legacy_local');
      } else if (active) {
        setAuthStatus('signed_out');
      }
      if (active) setLoading(false);
      return () => { active = false; };
    }
    restoreSupabaseSession()
      .then((restored) => {
        if (active) applySession(restored, restored ? 'authenticated' : 'signed_out');
      })
      .catch((error) => {
        if (!active) return;
        if ((error.networkError || error.status >= 500 || error.status === 429) && cached?.access_token && Number(cached.expires_at) * 1000 > Date.now()) {
          applySession(cached, 'offline');
        } else {
          clearStoredSession();
          applySession(null, 'signed_out');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [applySession]);

  useEffect(() => {
    if (!session?.refresh_token || !session?.expires_at) return undefined;
    let active = true;
    const refreshIn = Math.max(1000, Number(session.expires_at) * 1000 - Date.now() - 60_000);
    const timer = window.setTimeout(async () => {
      try {
        const refreshed = await refreshSupabaseSession(session.refresh_token);
        if (active) applySession(refreshed, 'authenticated');
      } catch (_) {
        if (active) {
          clearStoredSession();
          applySession(null, 'signed_out');
        }
      }
    }, refreshIn);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [session?.refresh_token, session?.expires_at, applySession]);

  // Cross-tab session sync
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== 'gudangai_supabase_session_v1') return;
      const sharedSession = readStoredSession();
      if (sharedSession?.access_token) {
        applySession(sharedSession, 'authenticated');
      } else if (!sharedSession) {
        applySession(null, 'signed_out');
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [applySession]);

  const login = useCallback(async (email, password) => {
    const nextSession = await signInWithPassword(email, password);
    applySession(nextSession, 'authenticated');
    return nextSession;
  }, [applySession]);

  const logout = useCallback(async () => {
    try { await signOutSupabase(); } catch (_) { /* ignore */ }
    clearStoredSession();
    applySession(null, 'signed_out');
  }, [applySession]);

  const updateProfile = useCallback((patch) => {
    const current = readProfile();
    const next = { ...current, ...patch };
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); } catch (_) {}
    setUser((prev) => prev ? { ...prev, ...next } : prev);
  }, []);

  // Local PIN helpers (device lock only)
  const verifyPin = useCallback((pin) => {
    try {
      const stored = localStorage.getItem('gudangai_pin') || DEFAULT_PIN;
      return String(pin || '') === String(stored);
    } catch (_) {
      return String(pin || '') === DEFAULT_PIN;
    }
  }, []);

  const changePin = useCallback((newPin) => {
    const value = String(newPin || '').trim();
    if (!/^\d{4,6}$/.test(value)) throw new Error('PIN harus 4–6 digit angka.');
    localStorage.setItem('gudangai_pin', value);
  }, []);

  const value = {
    user,
    session,
    loading,
    authStatus,
    login,
    logout,
    updateProfile,
    verifyPin,
    changePin,
    isSupabase: isSupabaseConfigured(),
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider');
  return ctx;
}

export default useAuth;
