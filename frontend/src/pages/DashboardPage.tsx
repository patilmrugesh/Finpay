import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Plus,
  QrCode,
  ScanLine,
  Send,
  Users,
} from 'lucide-react';
import { ContactSummary, finpayApi, WalletTransaction } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import { Button, Card, Skeleton } from '@/components/ui/primitives';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getInitials(name: string | null | undefined, fallback?: string | null): string {
  const source = (name || fallback || 'FP').trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

export default function DashboardPage() {
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const [hideBalance, setHideBalance] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  const balanceQuery = useQuery({
    queryKey: ['wallet', 'balance', user?.userId],
    queryFn: () => finpayApi.getBalance(user!.userId, token!),
    enabled: Boolean(user && token),
  });

  const contactsQuery = useQuery({
    queryKey: ['contacts', user?.userId],
    queryFn: () => finpayApi.getRecentContacts(user!.userId, token!),
    enabled: Boolean(user && token),
  });

  const txQuery = useQuery({
    queryKey: ['wallet', 'transactions', user?.userId],
    queryFn: () => finpayApi.getTransactions(user!.userId, token!),
    enabled: Boolean(user && token),
  });

  const { totalIn, totalOut } = useMemo(() => {
    let inc = 0;
    let out = 0;
    for (const tx of txQuery.data ?? []) {
      const isCredit = tx.transactionType === 'DEPOSIT' || tx.transactionType === 'TRANSFER_RECEIVED';
      if (isCredit) inc += tx.amount;
      else out += tx.amount;
    }
    return { totalIn: inc, totalOut: out };
  }, [txQuery.data]);

  const copyFinpayId = async () => {
    if (!user?.finpayId) return;
    await navigator.clipboard.writeText(user.finpayId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const firstName = user?.fullName?.split(' ')[0] || 'there';
  const contacts = (contactsQuery.data ?? []).slice(0, 6);
  const recent = (txQuery.data ?? []).slice(0, 6);

  return (
    <div className="space-y-8">
      {/* Greeting & FinPay ID */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {getGreeting()}, {firstName}
          </h1>
          <div className="flex items-center gap-2 mt-1 text-sm text-slate-500 dark:text-slate-400">
            <span>FinPay ID:</span>
            <span className="font-medium text-[#2457E7] dark:text-blue-400">
              {user?.finpayId || user?.email}
            </span>
            {user?.finpayId && (
              <button
                type="button"
                aria-label="Copy FinPay ID"
                onClick={copyFinpayId}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              >
                {copiedId ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedId ? 'Copied' : 'Copy'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Primary Wallet Balance & Quick Actions */}
      <Card className="p-6 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <span>Available Balance</span>
              <button
                type="button"
                aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
                onClick={() => setHideBalance((h) => !h)}
                className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {hideBalance ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {balanceQuery.isLoading ? (
              <Skeleton className="h-10 w-44 mt-2" />
            ) : (
              <div
                className="mt-1 text-3xl sm:text-4xl font-semibold tracking-tight tabular-nums"
                data-testid="wallet-balance"
              >
                {hideBalance
                  ? '₹•••••'
                  : formatCurrency(balanceQuery.data?.balance ?? 0, balanceQuery.data?.currency ?? 'INR')}
              </div>
            )}
          </div>
          <Link to="/funding" className="shrink-0">
            <Button variant="outline" size="sm">
              <Plus className="h-4 w-4" />
              Add / Withdraw
            </Button>
          </Link>
        </div>

        {/* 4 Core Consumer Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <Link
            to="/people"
            className="flex items-center gap-3 rounded-xl bg-[#2457E7] text-white p-3.5 hover:bg-[#1d4ed8] transition-colors"
          >
            <Send className="h-4 w-4 shrink-0" />
            <span className="text-sm font-medium">Pay anyone</span>
          </Link>

          <Link
            to="/receive?tab=scan"
            className="flex items-center gap-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 p-3.5 transition-colors"
          >
            <ScanLine className="h-4 w-4 text-[#2457E7] dark:text-blue-400 shrink-0" />
            <span className="text-sm font-medium">Scan QR</span>
          </Link>

          <Link
            to="/receive"
            className="flex items-center gap-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 p-3.5 transition-colors"
          >
            <QrCode className="h-4 w-4 text-[#2457E7] dark:text-blue-400 shrink-0" />
            <span className="text-sm font-medium">Receive</span>
          </Link>

          <Link
            to="/funding"
            className="flex items-center gap-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 p-3.5 transition-colors"
          >
            <Plus className="h-4 w-4 text-[#2457E7] dark:text-blue-400 shrink-0" />
            <span className="text-sm font-medium">Add money</span>
          </Link>
        </div>
      </Card>

      {/* People */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">People</h2>
          <Link to="/people" className="text-xs font-medium text-[#2457E7] dark:text-blue-400 hover:underline">
            View all
          </Link>
        </div>

        {contactsQuery.isLoading ? (
          <div className="flex gap-4 overflow-x-auto pb-1">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-16 w-16 rounded-full shrink-0" />
            ))}
          </div>
        ) : contacts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-medium">No recent contacts yet</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Find someone by their FinPay ID to send your first payment.
                </p>
              </div>
            </div>
            <Link to="/people">
              <Button size="sm" variant="outline">
                Find person
              </Button>
            </Link>
          </div>
        ) : (
          <div className="flex gap-4 overflow-x-auto pb-2">
            {contacts.map((c: ContactSummary) => (
              <button
                key={c.userId}
                type="button"
                onClick={() =>
                  navigate(`/people/${c.userId}`, {
                    state: {
                      peer: { userId: c.userId, fullName: c.fullName, finpayId: c.finpayId },
                    },
                  })
                }
                className="flex flex-col items-center gap-1.5 w-16 shrink-0 group cursor-pointer"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#2457E7]/10 text-[#2457E7] dark:bg-blue-950/60 dark:text-blue-300 font-semibold text-sm group-hover:bg-[#2457E7] group-hover:text-white transition-colors">
                  {getInitials(c.fullName, c.finpayId)}
                </div>
                <span className="text-xs font-medium truncate w-full text-center">
                  {(c.fullName || c.finpayId || 'Contact').split(' ')[0]}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Recent Activity & Summary */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2 space-y-3 min-w-0">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Recent Activity</h2>
            <Link
              to="/transactions"
              className="text-xs font-medium text-[#2457E7] dark:text-blue-400 hover:underline flex items-center gap-0.5"
            >
              See all <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <Card className="divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {txQuery.isLoading ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3].map((n) => (
                  <Skeleton key={n} className="h-12 w-full" />
                ))}
              </div>
            ) : recent.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No transactions yet. Add simulated funds or pay someone to get started.
              </div>
            ) : (
              recent.map((tx: WalletTransaction) => {
                const isCredit =
                  tx.transactionType === 'DEPOSIT' || tx.transactionType === 'TRANSFER_RECEIVED';
                return (
                  <div key={tx.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                          isCredit
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isCredit ? (
                          <ArrowDownLeft className="h-4 w-4" />
                        ) : (
                          <ArrowUpRight className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {tx.counterpartyName
                            ? `${tx.transactionType === 'TRANSFER_SENT' ? 'To' : 'From'} ${tx.counterpartyName}`
                            : tx.description || tx.transactionType.replace('_', ' ')}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {tx.counterpartyFinpayId ? `${tx.counterpartyFinpayId} · ` : ''}
                          {formatDateTime(tx.timestamp)}
                        </p>
                      </div>
                    </div>
                    <div
                      className={`text-sm font-semibold tabular-nums shrink-0 ${
                        isCredit ? 'text-emerald-700 dark:text-emerald-400' : ''
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {formatCurrency(tx.amount)}
                    </div>
                  </div>
                );
              })
            )}
          </Card>
        </section>

        {/* Secondary Financial Summary derived from actual backend data */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold">Summary</h2>
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-500 dark:text-slate-400">Money in</span>
              <span className="text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                +{formatCurrency(totalIn)}
              </span>
            </div>
            <div className="border-t border-slate-100 dark:border-slate-800 pt-4 flex items-center justify-between">
              <span className="text-sm text-slate-500 dark:text-slate-400">Money out</span>
              <span className="text-sm font-semibold tabular-nums">
                -{formatCurrency(totalOut)}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
              Calculated from your recorded wallet transactions.
            </p>
          </Card>
        </section>
      </div>
    </div>
  );
}
