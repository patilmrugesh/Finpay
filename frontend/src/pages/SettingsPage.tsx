import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, LogOut, Moon, Sun } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { parseJwtExp } from '@/lib/utils';
import { Button, Card } from '@/components/ui/primitives';

export default function SettingsPage() {
  const { user, token, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);

  const expMs = token ? parseJwtExp(token) : null;

  const copyUserId = async () => {
    if (!user?.userId) return;
    await navigator.clipboard.writeText(user.userId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Your FinPay profile, appearance, and session preferences.
        </p>
      </div>

      <Card className="p-6 space-y-4">
        <h2 className="text-base font-semibold">Profile</h2>
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 text-sm">
          <div className="p-3.5 flex justify-between">
            <span className="text-zinc-500">Full Name</span>
            <span className="font-medium">{user?.fullName}</span>
          </div>
          <div className="p-3.5 flex items-center justify-between gap-3">
            <span className="text-zinc-500">FinPay ID</span>
            <div className="flex items-center gap-2">
              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                {user?.finpayId || '—'}
              </span>
              {user?.finpayId && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    await navigator.clipboard.writeText(user.finpayId);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  aria-label="Copy FinPay ID"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
              )}
            </div>
          </div>
          <div className="p-3.5 flex justify-between">
            <span className="text-zinc-500">Email</span>
            <span className="font-medium">{user?.email}</span>
          </div>
          <div className="p-3.5 flex items-center justify-between gap-3">
            <span className="text-zinc-500">Account ID</span>
            <div className="flex items-center gap-2">
              <span className="font-mono-code text-xs truncate max-w-[180px] sm:max-w-none">
                {user?.userId}
              </span>
              <Button variant="outline" size="sm" onClick={copyUserId} aria-label="Copy account ID">
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      <Card className="p-6 space-y-4">
        <h2 className="text-base font-semibold">Appearance &amp; Session</h2>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-medium">Theme Preference</div>
            <div className="text-xs text-zinc-500">Currently using {theme} mode</div>
          </div>
          <Button variant="outline" size="sm" onClick={toggleTheme}>
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            Switch to {theme === 'dark' ? 'Light' : 'Dark'}
          </Button>
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-zinc-200 dark:border-zinc-800">
          <div>
            <div className="text-sm font-medium">Current Session</div>
            <div className="text-xs text-zinc-500">
              Expires: {expMs ? new Date(expMs).toLocaleString() : 'Unknown'}
            </div>
          </div>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              logout();
              navigate('/auth');
            }}
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </Button>
        </div>
      </Card>
    </div>
  );
}
