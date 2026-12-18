import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AuthResponse, setUnauthorizedHandler } from './api';
import { isJwtExpired } from './utils';

export interface AuthUser {
  userId: string;
  email: string;
  fullName: string;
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
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token: string; user: AuthUser };
    if (!parsed.token || isJwtExpired(parsed.token)) {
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
      role: auth.role,
    };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ token: auth.token, user: nextUser }));
    setToken(auth.token);
    setUser(nextUser);
    setSessionExpiredMessage(null);
  }, []);

  const clearExpiredMessage = useCallback(() => setSessionExpiredMessage(null), []);

  useEffect(() => {
    setUnauthorizedHandler(() => logout('Your session expired. Please sign in again.'));
  }, [logout]);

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
