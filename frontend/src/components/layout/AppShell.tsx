import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Bell,
  Home,
  ListOrdered,
  LogOut,
  Menu,
  Moon,
  QrCode,
  RefreshCw,
  Settings,
  Sun,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useRealtime } from '@/lib/realtime-context';
import { useTheme } from '@/lib/theme-context';
import { cn, formatCurrency, formatRelativeTime } from '@/lib/utils';
import { Button } from '@/components/ui/primitives';

const DESKTOP_NAV_ITEMS = [
  { to: '/dashboard', label: 'Home', icon: Home },
  { to: '/people', label: 'People & Payments', icon: Users },
  { to: '/transactions', label: 'Activity', icon: ListOrdered },
  { to: '/funding', label: 'Add & Withdraw', icon: Wallet },
  { to: '/receive', label: 'Receive Money', icon: QrCode },
  { to: '/settings', label: 'Profile', icon: Settings },
];

const MOBILE_BOTTOM_ITEMS = [
  { to: '/dashboard', label: 'Home', icon: Home },
  { to: '/people', label: 'People', icon: Users },
  { to: '/transactions', label: 'Activity', icon: ListOrdered },
  { to: '/settings', label: 'Profile', icon: User },
];

export function AppShell() {
  const { user, isAuthenticated, logout } = useAuth();
  const { status, unreadCount, clearUnread, recentNotifications } = useRealtime();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const logoTarget = isAuthenticated ? '/dashboard' : '/';

  const handleLogout = () => {
    logout();
    navigate('/auth');
  };

  const navList = (onClickItem?: () => void) => (
    <nav className="flex flex-col gap-1 px-3 py-4" aria-label="Main navigation">
      {DESKTOP_NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onClickItem}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
              isActive
                ? 'bg-[#2457E7]/10 text-[#2457E7] dark:bg-[#3b6cf0]/15 dark:text-[#7da2ff]'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-[#172033] dark:hover:text-slate-100'
            )
          }
        >
          <Icon className="h-4 w-4 shrink-0" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] dark:bg-[#0F172A] text-[#172033] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162033]">
        <div className="flex h-16 items-center gap-2.5 px-5 border-b border-slate-200 dark:border-slate-800">
          <Link
            to={logoTarget}
            aria-label="FinPay Home"
            className="flex items-center gap-2.5 font-semibold tracking-tight text-[#172033] dark:text-white"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2457E7] text-white font-bold text-sm">
              FP
            </span>
            <span className="text-base">FinPay</span>
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto">{navList()}</div>

        {user && (
          <div className="border-t border-slate-200 dark:border-slate-800 p-4">
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-xs space-y-0.5">
              <div className="font-semibold text-[#172033] dark:text-slate-100 truncate">
                {user.fullName}
              </div>
              <div className="text-[#2457E7] dark:text-blue-400 font-medium truncate">
                {user.finpayId || user.email}
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[80vw] bg-white dark:bg-[#162033] border-r border-slate-200 dark:border-slate-800 flex flex-col z-10">
            <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200 dark:border-slate-800">
              <Link
                to={logoTarget}
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 font-semibold text-[#172033] dark:text-white"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2457E7] text-white font-bold text-xs">
                  FP
                </span>
                <span>FinPay</span>
              </Link>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{navList(() => setMobileOpen(false))}</div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#162033]/95 backdrop-blur-xs flex items-center justify-between px-4 sm:px-6 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link
              to={logoTarget}
              className="lg:hidden flex items-center gap-2 font-semibold text-sm text-[#172033] dark:text-white"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2457E7] text-white font-bold text-xs">
                FP
              </span>
              <span>FinPay</span>
            </Link>
            {status === 'reconnecting' && (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-full px-2.5 py-0.5"
              >
                <RefreshCw className="h-3 w-3 animate-spin" />
                Reconnecting...
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 relative">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Notifications"
              onClick={() => {
                setNotifOpen((o) => !o);
                clearUnread();
              }}
              className="relative"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#2457E7]" />
              )}
            </Button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#162033] shadow-lg p-3 z-50">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-semibold">Recent Updates</span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                {recentNotifications.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">No new notifications yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
                    {recentNotifications.slice(0, 6).map((n) => (
                      <div key={n.eventId} className="py-2.5 text-xs flex justify-between gap-2">
                        <div>
                          <div className="font-medium">
                            {n.eventType === 'TRANSFER_COMPLETED'
                              ? n.recipientUserId === user?.userId
                                ? 'Payment received'
                                : 'Payment sent'
                              : n.eventType === 'DEPOSIT_COMPLETED'
                              ? 'Money added'
                              : 'Withdrawal completed'}
                          </div>
                          <div className="text-slate-500">{formatRelativeTime(n.timestamp)}</div>
                        </div>
                        <span className="font-semibold tabular-nums">
                          {formatCurrency(n.amount, n.currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <Button variant="ghost" size="sm" aria-label="Toggle theme" onClick={toggleTheme}>
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            {user && (
              <Button variant="ghost" size="sm" onClick={handleLogout} aria-label="Log out">
                <LogOut className="h-4 w-4 sm:mr-1" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-5xl w-full mx-auto pb-24 lg:pb-10">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation: Home, People, Activity, Profile */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#162033]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-4 h-16">
          {MOBILE_BOTTOM_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
                  isActive
                    ? 'text-[#2457E7] dark:text-[#7da2ff]'
                    : 'text-slate-500 dark:text-slate-400 hover:text-[#172033] dark:hover:text-slate-100'
                )
              }
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
