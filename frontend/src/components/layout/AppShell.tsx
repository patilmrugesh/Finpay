import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Home,
  ListOrdered,
  LogOut,
  Menu,
  Moon,
  QrCode,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/primitives';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Home', icon: Home },
  { to: '/people', label: 'People & Payments', icon: Users },
  { to: '/transactions', label: 'Transactions', icon: ListOrdered },
  { to: '/funding', label: 'My Wallet', icon: Wallet },
  { to: '/receive', label: 'Receive Money', icon: QrCode },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const MOBILE_BOTTOM_ITEMS = [
  { to: '/dashboard', label: 'Home', icon: Home },
  { to: '/people', label: 'People', icon: Users },
  { to: '/receive', label: 'Receive', icon: QrCode },
  { to: '/funding', label: 'Wallet', icon: Wallet },
  { to: '/transactions', label: 'History', icon: ListOrdered },
];

export function AppShell() {
  const { user, isAuthenticated, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const logoTarget = isAuthenticated ? '/dashboard' : '/';

  const handleLogout = () => {
    logout();
    navigate('/auth');
  };

  const navList = (onClickItem?: () => void) => (
    <nav className="flex flex-col gap-1 px-3 py-4" aria-label="Main navigation">
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onClickItem}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
              isActive
                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-zinc-900 dark:hover:text-zinc-100'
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
    <div className="min-h-screen flex bg-zinc-50 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0c0c0f]">
        <div className="flex h-16 items-center gap-2.5 px-5 border-b border-zinc-200 dark:border-zinc-800/90">
          <Link
            to={logoTarget}
            aria-label="FinPay Home"
            className="flex items-center gap-2.5 font-semibold tracking-tight"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950 font-bold text-sm">
              FP
            </span>
            <span>FinPay</span>
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto">{navList()}</div>

        <div className="border-t border-zinc-200 dark:border-zinc-800/90 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>Simulated Wallet · Protected</span>
          </div>
          {user && (
            <div className="rounded-xl bg-zinc-100 dark:bg-zinc-900 p-3 text-xs space-y-0.5">
              <div className="font-medium truncate">{user.fullName}</div>
              <div className="text-emerald-600 dark:text-emerald-400 font-medium truncate">
                {user.finpayId || user.email}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[80vw] bg-white dark:bg-[#0c0c0f] border-r border-zinc-200 dark:border-zinc-800 flex flex-col z-10">
            <div className="flex h-16 items-center justify-between px-5 border-b border-zinc-200 dark:border-zinc-800">
              <Link
                to={logoTarget}
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 font-semibold"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950 font-bold text-xs">
                  FP
                </span>
                <span>FinPay</span>
              </Link>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{navList(() => setMobileOpen(false))}</div>
            {user && (
              <div className="border-t border-zinc-200 dark:border-zinc-800 p-4 text-xs">
                <div className="font-medium truncate">{user.fullName}</div>
                <div className="text-emerald-600 dark:text-emerald-400 truncate">
                  {user.finpayId || user.email}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-zinc-200 dark:border-zinc-800/90 bg-white/80 dark:bg-[#09090b]/85 backdrop-blur-md flex items-center justify-between px-4 sm:px-6 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link
              to={logoTarget}
              className="lg:hidden flex items-center gap-2 font-semibold text-sm"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950 font-bold text-xs">
                FP
              </span>
              <span>FinPay</span>
            </Link>
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 hidden lg:inline">
              Your money. Your way.
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Toggle theme"
              onClick={toggleTheme}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            {user && (
              <Button variant="ghost" size="sm" onClick={handleLogout} aria-label="Log out">
                <LogOut className="h-4 w-4 sm:mr-1.5" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto pb-24 lg:pb-8">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-[#0c0c0f]/95 backdrop-blur-md"
      >
        <div className="grid grid-cols-5 h-16">
          {MOBILE_BOTTOM_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
                  isActive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                )
              }
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
