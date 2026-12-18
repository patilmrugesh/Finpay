import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Copy,
  PlusCircle,
  QrCode,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { finpayApi, WalletTransaction } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import { Badge, Button, Card, Skeleton } from '@/components/ui/primitives';

export default function DashboardPage() {
  const { user, token } = useAuth();
  const [copiedId, setCopiedId] = useState(false);

  const copyFinpayId = async () => {
    if (!user?.finpayId) return;
    await navigator.clipboard.writeText(user.finpayId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const balanceQuery = useQuery({
    queryKey: ['wallet', 'balance', user?.userId],
    queryFn: () => finpayApi.getBalance(user!.userId, token!),
    enabled: Boolean(user && token),
  });

  const txQuery = useQuery({
    queryKey: ['wallet', 'transactions', user?.userId],
    queryFn: () => finpayApi.getTransactions(user!.userId, token!),
    enabled: Boolean(user && token),
  });

  const { income, expenses, chartData } = useMemo(() => {
    const txs = txQuery.data ?? [];
    let inc = 0;
    let exp = 0;
    const byDay = new Map<string, { date: string; inflow: number; outflow: number }>();

    for (const tx of txs) {
      const isCredit = tx.transactionType === 'DEPOSIT' || tx.transactionType === 'TRANSFER_RECEIVED';
      if (isCredit) inc += tx.amount;
      else exp += tx.amount;

      const day = new Date(tx.timestamp).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      });
      const entry = byDay.get(day) ?? { date: day, inflow: 0, outflow: 0 };
      if (isCredit) entry.inflow += tx.amount;
      else entry.outflow += tx.amount;
      byDay.set(day, entry);
    }

    return {
      income: inc,
      expenses: exp,
      chartData: Array.from(byDay.values()).reverse().slice(-10),
    };
  }, [txQuery.data]);

  const recent = (txQuery.data ?? []).slice(0, 6);

  const refetchAll = () => {
    balanceQuery.refetch();
    txQuery.refetch();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Welcome back{user?.fullName ? `, ${user.fullName.split(' ')[0]}` : ''}
          </h1>
          <div className="flex items-center gap-2 mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            <span>FinPay ID:</span>
            <span className="font-medium text-emerald-600 dark:text-emerald-400">
              {user?.finpayId || user?.email}
            </span>
            {user?.finpayId && (
              <button
                type="button"
                aria-label="Copy FinPay ID"
                onClick={copyFinpayId}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                {copiedId ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedId ? 'Copied' : 'Copy'}
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={refetchAll} disabled={balanceQuery.isFetching}>
            <RefreshCw className={`h-4 w-4 ${balanceQuery.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Link to="/receive">
            <Button variant="secondary" size="sm">
              <QrCode className="h-4 w-4" />
              Receive
            </Button>
          </Link>
          <Link to="/funding">
            <Button variant="secondary" size="sm">
              <PlusCircle className="h-4 w-4" />
              My Wallet
            </Button>
          </Link>
          <Link to="/people">
            <Button size="sm">
              <ArrowLeftRight className="h-4 w-4" />
              Send Money
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-5 relative overflow-hidden">
          <div className="flex items-center justify-between text-sm text-zinc-500 dark:text-zinc-400">
            <span>Available Balance</span>
            <Wallet className="h-4 w-4 text-emerald-500" />
          </div>
          {balanceQuery.isLoading ? (
            <Skeleton className="h-9 w-40 mt-3" />
          ) : (
            <motion.div
              key={balanceQuery.data?.balance}
              initial={{ opacity: 0.6, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="mt-2 text-3xl font-semibold tracking-tight tabular-nums"
              data-testid="wallet-balance"
            >
              {formatCurrency(balanceQuery.data?.balance ?? 0, balanceQuery.data?.currency ?? 'INR')}
            </motion.div>
          )}
          <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            Simulated {balanceQuery.data?.currency ?? 'INR'} wallet
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-sm text-zinc-500 dark:text-zinc-400">
            <span>Total Inflow</span>
            <ArrowDownLeft className="h-4 w-4 text-emerald-500" />
          </div>
          {txQuery.isLoading ? (
            <Skeleton className="h-9 w-32 mt-3" />
          ) : (
            <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
              +{formatCurrency(income)}
            </div>
          )}
          <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            Derived from deposits &amp; received transfers
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between text-sm text-zinc-500 dark:text-zinc-400">
            <span>Total Outflow</span>
            <ArrowUpRight className="h-4 w-4 text-indigo-400" />
          </div>
          {txQuery.isLoading ? (
            <Skeleton className="h-9 w-32 mt-3" />
          ) : (
            <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
              -{formatCurrency(expenses)}
            </div>
          )}
          <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            Derived from withdrawals &amp; sent transfers
          </div>
        </Card>
      </div>

      {/* Chart + Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold">Cash Flow</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Summary of your deposits, transfers, and withdrawals
              </p>
            </div>
            <Badge variant="emerald">Updated</Badge>
          </div>

          {txQuery.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : chartData.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-zinc-300 dark:border-zinc-800 rounded-lg p-6">
              <p className="text-sm font-medium">No transactions yet</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-xs">
                Fund your wallet with a simulated payment or receive a P2P transfer to see cash flow.
              </p>
              <Link to="/funding" className="mt-4">
                <Button size="sm">Add Money</Button>
              </Link>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="inflowGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="outflowGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" opacity={0.4} />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#a1a1aa' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#a1a1aa' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111114',
                      borderColor: '#27272a',
                      borderRadius: '8px',
                      color: '#fafafa',
                    }}
                  />
                  <Area type="monotone" dataKey="inflow" stroke="#10b981" fill="url(#inflowGrad)" name="Inflow" />
                  <Area type="monotone" dataKey="outflow" stroke="#6366f1" fill="url(#outflowGrad)" name="Outflow" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-2 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold">Recent Activity</h2>
            <Link to="/transactions" className="text-xs font-medium text-emerald-500 hover:underline">
              View all
            </Link>
          </div>

          {txQuery.isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-14 w-full" />
              ))}
            </div>
          ) : recent.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-10 text-zinc-500 dark:text-zinc-400 text-sm">
              No recent activity on this wallet.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800/80">
              {recent.map((tx: WalletTransaction) => {
                const isCredit =
                  tx.transactionType === 'DEPOSIT' || tx.transactionType === 'TRANSFER_RECEIVED';
                return (
                  <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">
                        {tx.counterpartyName
                          ? `${tx.transactionType === 'TRANSFER_SENT' ? 'To' : 'From'} ${tx.counterpartyName}`
                          : tx.description || tx.transactionType.replace('_', ' ')}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {tx.counterpartyFinpayId ? `${tx.counterpartyFinpayId} · ` : ''}
                        {formatDateTime(tx.timestamp)}
                      </p>
                    </div>
                    <div
                      className={`text-sm font-semibold tabular-nums shrink-0 ${
                        isCredit ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {formatCurrency(tx.amount)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
