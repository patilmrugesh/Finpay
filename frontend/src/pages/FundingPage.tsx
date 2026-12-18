import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  ApiError,
  finpayApi,
  PaymentMethod,
  PaymentResponse,
  TransactionActionResponse,
} from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';

const depositSchema = z.object({
  amount: z.coerce.number().min(1, 'Minimum simulated deposit is ₹1.00'),
  paymentMethod: z.enum(['UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'NET_BANKING']),
});

const withdrawSchema = z.object({
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  description: z.string().max(120).optional(),
});

type DepositValues = z.infer<typeof depositSchema>;
type WithdrawValues = z.infer<typeof withdrawSchema>;

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'UPI', label: 'Simulated UPI' },
  { value: 'CREDIT_CARD', label: 'Simulated Credit Card' },
  { value: 'DEBIT_CARD', label: 'Simulated Debit Card' },
  { value: 'NET_BANKING', label: 'Simulated Net Banking' },
];

export default function FundingPage() {
  const { user, token } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'deposit' | 'withdraw'>('deposit');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => `pay-${crypto.randomUUID()}`);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paymentResult, setPaymentResult] = useState<PaymentResponse | null>(null);
  const [withdrawResult, setWithdrawResult] = useState<TransactionActionResponse | null>(null);

  const balanceQuery = useQuery({
    queryKey: ['wallet', 'balance', user?.userId],
    queryFn: () => finpayApi.getBalance(user!.userId, token!),
    enabled: Boolean(user && token),
  });

  const depositForm = useForm<DepositValues>({
    resolver: zodResolver(depositSchema),
    defaultValues: { amount: 500, paymentMethod: 'UPI' },
  });

  const withdrawForm = useForm<WithdrawValues>({
    resolver: zodResolver(withdrawSchema),
    defaultValues: { amount: 100, description: 'Simulated Withdrawal' },
  });

  // Safe polling when payment is PENDING_RECONCILIATION
  useEffect(() => {
    if (!paymentResult || paymentResult.status !== 'PENDING_RECONCILIATION' || !token) return;
    const timer = setInterval(async () => {
      try {
        const page = await finpayApi.getPaymentHistoryPaged(0, 10, token);
        const match = page.content.find((p) => p.paymentId === paymentResult.paymentId);
        if (match && match.status !== 'PENDING_RECONCILIATION') {
          setPaymentResult(match);
          queryClient.invalidateQueries({ queryKey: ['wallet'] });
          queryClient.invalidateQueries({ queryKey: ['payments'] });
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [paymentResult, token, queryClient]);

  const handleDeposit = async (values: DepositValues) => {
    if (!token || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await finpayApi.chargePayment(
        { amount: values.amount, currency: 'INR', paymentMethod: values.paymentMethod },
        idempotencyKey,
        token
      );
      setPaymentResult(res);
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
      queryClient.invalidateQueries({ queryKey: ['payments'] });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Payment request interrupted. Retry below preserves your Idempotency-Key.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (values: WithdrawValues) => {
    if (!user || !token || submitting) return;
    const avail = balanceQuery.data?.balance ?? 0;
    if (values.amount > avail) {
      setError(`Insufficient balance. Available: ${formatCurrency(avail)}`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await finpayApi.withdraw(
        user.userId,
        { amount: values.amount, description: values.description || 'Withdrawal' },
        idempotencyKey,
        token
      );
      setWithdrawResult(res);
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Withdrawal failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAll = (nextTab: 'deposit' | 'withdraw') => {
    setTab(nextTab);
    setPaymentResult(null);
    setWithdrawResult(null);
    setError(null);
    setIdempotencyKey(`${nextTab === 'deposit' ? 'pay' : 'wd'}-${crypto.randomUUID()}`);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Add Money &amp; Withdraw</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Simulated payment orchestration with idempotency keys and reconciliation support.
        </p>
      </div>

      <div className="grid grid-cols-2 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-1">
        <button
          type="button"
          onClick={() => resetAll('deposit')}
          className={`rounded-md py-2 text-sm font-medium transition-colors cursor-pointer ${
            tab === 'deposit'
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
              : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          Add Money (Mock Charge)
        </button>
        <button
          type="button"
          onClick={() => resetAll('withdraw')}
          className={`rounded-md py-2 text-sm font-medium transition-colors cursor-pointer ${
            tab === 'withdraw'
              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
              : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
          }`}
        >
          Withdraw Funds
        </button>
      </div>

      <Card className="p-6 space-y-5">
        <div className="flex items-center justify-between rounded-lg bg-zinc-100 dark:bg-zinc-900 px-4 py-3 text-sm">
          <span className="text-zinc-500 dark:text-zinc-400">Current Balance</span>
          <span className="font-semibold tabular-nums">
            {formatCurrency(balanceQuery.data?.balance ?? 0)}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {tab === 'deposit' && !paymentResult && (
          <form onSubmit={depositForm.handleSubmit(handleDeposit)} className="space-y-4" noValidate>
            <div className="rounded-lg border border-indigo-500/25 bg-indigo-500/8 px-3.5 py-2.5 text-xs text-indigo-700 dark:text-indigo-300">
              Simulated gateway: no real card numbers or bank credentials are collected. Amounts ending in
              <span className="font-mono-code font-semibold"> 999.00</span> simulate an issuing-bank decline.
            </div>

            <div className="space-y-1.5">
              <label htmlFor="deposit-amount" className="text-sm font-medium">
                Amount (INR)
              </label>
              <Input
                id="deposit-amount"
                type="number"
                step="0.01"
                className="tabular-nums"
                {...depositForm.register('amount')}
              />
              {depositForm.formState.errors.amount && (
                <p className="text-xs text-rose-500">{depositForm.formState.errors.amount.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="text-sm font-medium block">Simulated Payment Method</span>
              <div className="grid grid-cols-2 gap-2">
                {METHODS.map((m) => {
                  const selected = depositForm.watch('paymentMethod') === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => depositForm.setValue('paymentMethod', m.value)}
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                        selected
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                      }`}
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-code">
              Idempotency-Key: {idempotencyKey}
            </div>

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Processing Mock Charge...' : 'Confirm Simulated Deposit'}
            </Button>
          </form>
        )}

        {tab === 'deposit' && paymentResult && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              {paymentResult.status === 'SUCCESS' && <CheckCircle2 className="h-7 w-7 text-emerald-500" />}
              {paymentResult.status === 'PENDING_RECONCILIATION' && (
                <Clock className="h-7 w-7 text-amber-500 animate-pulse" />
              )}
              {paymentResult.status === 'FAILED' && <XCircle className="h-7 w-7 text-rose-500" />}
              <div>
                <h2 className="text-lg font-semibold">
                  {paymentResult.status === 'SUCCESS'
                    ? 'Payment Succeeded'
                    : paymentResult.status === 'PENDING_RECONCILIATION'
                    ? 'Pending Reconciliation'
                    : 'Payment Declined'}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {paymentResult.status === 'PENDING_RECONCILIATION'
                    ? 'Polling payment reconciliation service automatically...'
                    : paymentResult.failureReason || 'Wallet credited atomically.'}
                </p>
              </div>
            </div>

            {/* Status Timeline */}
            <div className="grid grid-cols-3 gap-2 text-xs text-center">
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 py-2 font-medium text-emerald-500">
                1. INITIATED
              </div>
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 py-2 font-medium text-emerald-500">
                2. GATEWAY CHECK
              </div>
              <div
                className={`rounded-lg border py-2 font-medium ${
                  paymentResult.status === 'SUCCESS'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                    : paymentResult.status === 'PENDING_RECONCILIATION'
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-500'
                }`}
              >
                3. {paymentResult.status}
              </div>
            </div>

            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 text-sm">
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Payment ID</span>
                <span className="font-mono-code text-xs">{paymentResult.paymentId}</span>
              </div>
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Reference</span>
                <span className="font-mono-code text-xs">{paymentResult.externalTransactionReference}</span>
              </div>
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Amount</span>
                <span className="font-semibold tabular-nums">{formatCurrency(paymentResult.amount)}</span>
              </div>
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Status</span>
                <Badge
                  variant={
                    paymentResult.status === 'SUCCESS'
                      ? 'emerald'
                      : paymentResult.status === 'PENDING_RECONCILIATION'
                      ? 'amber'
                      : 'rose'
                  }
                >
                  {paymentResult.status}
                </Badge>
              </div>
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Timestamp</span>
                <span>{formatDateTime(paymentResult.timestamp)}</span>
              </div>
            </div>

            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => resetAll('deposit')}>
                New Deposit
              </Button>
              {paymentResult.status === 'PENDING_RECONCILIATION' && (
                <Button
                  className="flex-1"
                  onClick={() => depositForm.handleSubmit(handleDeposit)()}
                  disabled={submitting}
                >
                  <RefreshCw className="h-4 w-4" />
                  Safe Idempotent Check
                </Button>
              )}
            </div>
          </div>
        )}

        {tab === 'withdraw' && !withdrawResult && (
          <form onSubmit={withdrawForm.handleSubmit(handleWithdraw)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="withdraw-amount" className="text-sm font-medium">
                Amount (INR)
              </label>
              <Input
                id="withdraw-amount"
                type="number"
                step="0.01"
                className="tabular-nums"
                {...withdrawForm.register('amount')}
              />
              {withdrawForm.formState.errors.amount && (
                <p className="text-xs text-rose-500">{withdrawForm.formState.errors.amount.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="withdraw-desc" className="text-sm font-medium">
                Description
              </label>
              <Input id="withdraw-desc" {...withdrawForm.register('description')} />
            </div>

            <div className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-code">
              Idempotency-Key: {idempotencyKey}
            </div>

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Processing Withdrawal...' : 'Confirm Withdrawal'}
            </Button>
          </form>
        )}

        {tab === 'withdraw' && withdrawResult && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-7 w-7 text-emerald-500" />
              <div>
                <h2 className="text-lg font-semibold">Withdrawal Completed</h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Debited atomically with row-level lock protection
                </p>
              </div>
            </div>
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 text-sm">
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Transaction ID</span>
                <span className="font-mono-code text-xs">{withdrawResult.transactionId}</span>
              </div>
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Amount</span>
                <span className="font-semibold tabular-nums">{formatCurrency(withdrawResult.amount)}</span>
              </div>
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">New Balance</span>
                <span className="font-semibold tabular-nums">{formatCurrency(withdrawResult.newBalance)}</span>
              </div>
            </div>
            <Button onClick={() => resetAll('withdraw')} className="w-full">
              New Withdrawal
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
