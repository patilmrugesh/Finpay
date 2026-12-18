import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, CheckCircle2, ShieldAlert } from 'lucide-react';
import { ApiError, finpayApi, TransferResponse } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';

const transferSchema = z.object({
  recipientUserId: z.string().uuid('Enter a valid recipient UUID'),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  description: z.string().max(120, 'Max 120 characters').optional(),
});

type TransferValues = z.infer<typeof transferSchema>;

export default function TransferPage() {
  const { user, token } = useAuth();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<'form' | 'confirm' | 'receipt'>('form');
  const [pendingValues, setPendingValues] = useState<TransferValues | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<TransferResponse | null>(null);

  const balanceQuery = useQuery({
    queryKey: ['wallet', 'balance', user?.userId],
    queryFn: () => finpayApi.getBalance(user!.userId, token!),
    enabled: Boolean(user && token),
  });

  const form = useForm<TransferValues>({
    resolver: zodResolver(transferSchema),
    defaultValues: { recipientUserId: '', amount: 0, description: '' },
  });

  const available = balanceQuery.data?.balance ?? 0;

  const onReview = (values: TransferValues) => {
    setError(null);
    if (values.recipientUserId === user?.userId) {
      setError('Cannot transfer funds to your own wallet.');
      return;
    }
    if (values.amount > available) {
      setError(`Insufficient balance. Available: ${formatCurrency(available)}`);
      return;
    }
    setPendingValues(values);
    setIdempotencyKey(`xfer-${crypto.randomUUID()}`);
    setStep('confirm');
  };

  const onConfirm = async () => {
    if (!pendingValues || !user || !token || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await finpayApi.transfer(
        user.userId,
        {
          recipientUserId: pendingValues.recipientUserId,
          amount: pendingValues.amount,
          description: pendingValues.description || 'P2P Transfer',
        },
        idempotencyKey,
        token
      );
      setReceipt(res);
      setStep('receipt');
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Transfer failed. You can safely retry with the same key.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetFlow = () => {
    form.reset();
    setPendingValues(null);
    setReceipt(null);
    setError(null);
    setIdempotencyKey(`xfer-${crypto.randomUUID()}`);
    setStep('form');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">P2P Money Transfer</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Atomic double-entry transfer with deterministic deadlock-free row locking and idempotency.
        </p>
      </div>

      <Card className="p-6 space-y-5">
        <div className="flex items-center justify-between rounded-lg bg-zinc-100 dark:bg-zinc-900 px-4 py-3 text-sm">
          <span className="text-zinc-500 dark:text-zinc-400">Available Balance</span>
          <span className="font-semibold tabular-nums">{formatCurrency(available)}</span>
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

        {step === 'form' && (
          <form onSubmit={form.handleSubmit(onReview)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="recipientUserId" className="text-sm font-medium">
                Recipient User ID (UUID)
              </label>
              <Input
                id="recipientUserId"
                placeholder="e.g. 559ec59a-ea6b-4e5e-b0a8-35895d1338d7"
                className="font-mono-code text-xs"
                {...form.register('recipientUserId')}
              />
              {form.formState.errors.recipientUserId && (
                <p className="text-xs text-rose-500">{form.formState.errors.recipientUserId.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="transfer-amount" className="text-sm font-medium">
                Amount (INR)
              </label>
              <Input
                id="transfer-amount"
                type="number"
                step="0.01"
                placeholder="100.00"
                className="tabular-nums"
                {...form.register('amount')}
              />
              {form.formState.errors.amount && (
                <p className="text-xs text-rose-500">{form.formState.errors.amount.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="transfer-desc" className="text-sm font-medium">
                Note (Optional)
              </label>
              <Input id="transfer-desc" placeholder="Dinner split" {...form.register('description')} />
            </div>

            <Button type="submit" className="w-full">
              <ArrowLeftRight className="h-4 w-4" />
              Review Transfer
            </Button>
          </form>
        )}

        {step === 'confirm' && pendingValues && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold">Confirm Transfer</h2>
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 text-sm">
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Recipient</span>
                <span className="font-mono-code text-xs">{pendingValues.recipientUserId}</span>
              </div>
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Amount</span>
                <span className="font-semibold tabular-nums">{formatCurrency(pendingValues.amount)}</span>
              </div>
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Idempotency Key</span>
                <span className="font-mono-code text-xs">{idempotencyKey}</span>
              </div>
            </div>

            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => setStep('form')} disabled={submitting}>
                Back
              </Button>
              <Button className="flex-1" onClick={onConfirm} disabled={submitting}>
                {submitting ? 'Processing...' : 'Confirm & Send'}
              </Button>
            </div>
          </div>
        )}

        {step === 'receipt' && receipt && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-7 w-7 text-emerald-500" />
              <div>
                <h2 className="text-lg font-semibold">Transfer Completed</h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Recorded atomically in PostgreSQL &amp; queued to Transactional Outbox
                </p>
              </div>
            </div>
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 text-sm">
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Transaction ID</span>
                <span className="font-mono-code text-xs">{receipt.transactionId}</span>
              </div>
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Amount Sent</span>
                <span className="font-semibold tabular-nums">{formatCurrency(receipt.amount)}</span>
              </div>
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Remaining Balance</span>
                <span className="font-semibold tabular-nums">{formatCurrency(receipt.senderRemainingBalance)}</span>
              </div>
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Status</span>
                <Badge variant="emerald">{receipt.status}</Badge>
              </div>
              <div className="p-3 flex justify-between">
                <span className="text-zinc-500">Timestamp</span>
                <span>{formatDateTime(receipt.timestamp)}</span>
              </div>
            </div>
            <Button onClick={resetFlow} className="w-full">
              New Transfer
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
