import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AuthResponse, finpayApi, setUnauthorizedHandler } from './api';
import { isJwtExpired } from './utils';

export interface AuthUser {
  userId: string;
  email: string;
  fullName: string;
  finpayId: string;
  role: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  isAuthenticated: boolean;
  sessionExpiredMessage: string | null;
  setSession: (auth: AuthResponse) => void;
  logout: (reason?: string) => void;
  clearExpiredMessage: () => void;
}

const STORAGE_KEY = 'finpay_session_v1';

const AuthContext = createContext<AuthContextValue | null>(null);

function loadStoredSession(): { token: string; user: AuthUser } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token: string; user: AuthUser };
    if (!parsed.token || isJwtExpired(parsed.token)) {
      localStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const initial = loadStoredSession();
  const [token, setToken] = useState<string | null>(initial?.token ?? null);
  const [user, setUser] = useState<AuthUser | null>(initial?.user ?? null);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);

  const logout = useCallback((reason?: string) => {
    localStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(STORAGE_KEY);
    setToken(null);
    setUser(null);
    if (reason) {
      setSessionExpiredMessage(reason);
    }
  }, []);

  const setSession = useCallback((auth: AuthResponse) => {
    const nextUser: AuthUser = {
      userId: auth.userId,
      email: auth.email,
      fullName: auth.fullName,
      finpayId: auth.finpayId ?? '',
      role: auth.role,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: auth.token, user: nextUser }));
    setToken(auth.token);
    setUser(nextUser);
    setSessionExpiredMessage(null);
  }, []);

  const clearExpiredMessage = useCallback(() => setSessionExpiredMessage(null), []);

  useEffect(() => {
    setUnauthorizedHandler(() => logout('Your session expired. Please sign in again.'));
  }, [logout]);

  // Hydrate missing finpayId on older sessions without logging out on transient errors
  useEffect(() => {
    if (!token || !user || user.finpayId) return;
    let cancelled = false;
    finpayApi
      .getMe(token)
      .then((me) => {
        if (cancelled) return;
        const updated: AuthUser = {
          userId: me.userId,
          email: me.email,
          fullName: me.fullName,
          finpayId: me.finpayId,
          role: me.role,
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user: updated }));
        setUser(updated);
      })
      .catch(() => {
        // Temporary network/503 failure must not clear session
      });
    return () => {
      cancelled = true;
    };
  }, [token, user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: Boolean(token && user && !isJwtExpired(token)),
        sessionExpiredMessage,
        setSession,
        logout,
        clearExpiredMessage,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
