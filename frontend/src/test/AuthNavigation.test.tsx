import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/lib/auth-context';
import { ThemeProvider } from '@/lib/theme-context';
import { AppShell } from '@/components/layout/AppShell';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { PublicOnlyRoute } from '@/components/layout/PublicOnlyRoute';

function makeValidJwt(): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      userId: '11111111-1111-1111-1111-111111111111',
      sub: 'alice@example.com',
      exp: Math.floor(Date.now() / 1000) + 3600,
    })
  );
  return `${header}.${payload}.sig`;
}

function seedSession() {
  localStorage.setItem(
    'finpay_session_v1',
    JSON.stringify({
      token: makeValidJwt(),
      user: {
        userId: '11111111-1111-1111-1111-111111111111',
        email: 'alice@example.com',
        fullName: 'Alice Sharma',
        finpayId: 'alice@finpay',
        role: 'ROLE_USER',
      },
    })
  );
}

function renderApp(initialPath: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider>
      <QueryClientProvider client={qc}>
        <AuthProvider>
          <MemoryRouter initialEntries={[initialPath]}>
            <Routes>
              <Route element={<PublicOnlyRoute />}>
                <Route path="/" element={<div>Landing Public</div>} />
                <Route path="/auth" element={<div>Auth Public</div>} />
              </Route>
              <Route element={<AppShell />}>
                <Route element={<ProtectedRoute />}>
                  <Route path="/dashboard" element={<div>Dashboard Home</div>} />
                  <Route path="/people" element={<div>People Page</div>} />
                </Route>
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

describe('Authentication & Navigation Guards', () => {
  beforeEach(() => {
    const ls = createMemoryStorage();
    const ss = createMemoryStorage();
    vi.stubGlobal('localStorage', ls);
    vi.stubGlobal('sessionStorage', ss);
  });

  it('redirects unauthenticated users from /dashboard to /auth', () => {
    renderApp('/dashboard');
    expect(screen.getByText('Auth Public')).toBeInTheDocument();
  });

  it('redirects authenticated users from / and /auth to /dashboard', () => {
    seedSession();
    renderApp('/');
    expect(screen.getByText('Dashboard Home')).toBeInTheDocument();
  });

  it('redirects authenticated users from /auth to /dashboard', () => {
    seedSession();
    renderApp('/auth');
    expect(screen.getByText('Dashboard Home')).toBeInTheDocument();
  });

  it('navigates authenticated users clicking FinPay logo to /dashboard instead of /', () => {
    seedSession();
    renderApp('/people');
    expect(screen.getByText('People Page')).toBeInTheDocument();

    const logoLink = screen.getByLabelText('FinPay Home');
    expect(logoLink).toHaveAttribute('href', '/dashboard');
    fireEvent.click(logoLink);
    expect(screen.getByText('Dashboard Home')).toBeInTheDocument();
  });

  it('hides Engineering Console from customer navigation', () => {
    seedSession();
    renderApp('/dashboard');
    expect(screen.queryByText(/Engineering Console/i)).not.toBeInTheDocument();
  });

  it('clears session on explicit sign out', () => {
    seedSession();
    renderApp('/dashboard');
    fireEvent.click(screen.getByLabelText('Log out'));
    expect(screen.getByText('Auth Public')).toBeInTheDocument();
    expect(localStorage.getItem('finpay_session_v1')).toBeNull();
  });
});
