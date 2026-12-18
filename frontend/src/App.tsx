import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/lib/auth-context';
import { RealtimeProvider } from '@/lib/realtime-context';
import { ThemeProvider } from '@/lib/theme-context';
import { AppShell } from '@/components/layout/AppShell';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { PublicOnlyRoute } from '@/components/layout/PublicOnlyRoute';

const LandingPage = lazy(() => import('@/pages/LandingPage'));
const AuthPage = lazy(() => import('@/pages/AuthPage'));
const DashboardPage = lazy(() => import('@/pages/DashboardPage'));
const PeoplePage = lazy(() => import('@/pages/PeoplePage'));
const ConversationPage = lazy(() => import('@/pages/ConversationPage'));
const ReceivePage = lazy(() => import('@/pages/ReceivePage'));
const FundingPage = lazy(() => import('@/pages/FundingPage'));
const TransactionsPage = lazy(() => import('@/pages/TransactionsPage'));
const EngineeringConsolePage = lazy(() => import('@/pages/EngineeringConsolePage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage'));

const DEV_CONSOLE_ENABLED = import.meta.env.VITE_ENABLE_DEV_CONSOLE === 'true';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: 1,
    },
  },
});

function PageLoader() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center text-sm text-zinc-500">
      Loading view...
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RealtimeProvider>
            <BrowserRouter>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route element={<PublicOnlyRoute />}>
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/auth" element={<AuthPage />} />
                </Route>

                <Route element={<AppShell />}>
                  <Route element={<ProtectedRoute />}>
                    <Route path="/dashboard" element={<DashboardPage />} />
                    <Route path="/people" element={<PeoplePage />} />
                    <Route path="/people/:peerUserId" element={<ConversationPage />} />
                    <Route path="/receive" element={<ReceivePage />} />
                    <Route path="/funding" element={<FundingPage />} />
                    <Route path="/transactions" element={<TransactionsPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="/transfer" element={<Navigate to="/people" replace />} />
                    {DEV_CONSOLE_ENABLED && (
                      <Route path="/dev/console" element={<EngineeringConsolePage />} />
                    )}
                  </Route>
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
            </BrowserRouter>
          </RealtimeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
