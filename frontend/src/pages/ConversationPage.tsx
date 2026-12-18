import { useMemo, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ApiError, TransferResponse, WalletTransaction, finpayApi } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatCurrency, formatDateTime, newIdempotencyKey } from '@/lib/utils';
import { Badge, Button, Card, Input, Skeleton } from '@/components/ui/primitives';

interface PeerState {
  userId: string;
  fullName: string | null;
  finpayId: string | null;
}

function getInitials(name: string | null | undefined, fallback?: string | null): string {
  const source = (name || fallback || 'FP').trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((today - target) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function ConversationPage() {
  const { peerUserId } = useParams<{ peerUserId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user, token } = useAuth();

  const statePeer = (location.state as { peer?: PeerState } | null)?.peer;

  const [payOpen, setPayOpen] = useState(searchParams.get('pay') === '1');
  const [payStep, setPayStep] = useState<'form' | 'confirm' | 'receipt'>('form');
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => newIdempotencyKey());
  const [payError, setPayError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<TransferResponse | null>(null);
  const [selectedTx, setSelectedTx] = useState<WalletTransaction | null>(null);

  const balanceQuery = useQuery({
    queryKey: ['balance', user?.userId],
    queryFn: () => finpayApi.getBalance(user!.userId, token!),
    enabled: Boolean(user && token),
  });

  const contactsQuery = useQuery({
    queryKey: ['contacts', user?.userId],
    queryFn: () => finpayApi.getRecentContacts(user!.userId, token!),
    enabled: Boolean(user && token),
  });

  const conversationQuery = useInfiniteQuery({
    queryKey: ['conversation', user?.userId, peerUserId],
    queryFn: ({ pageParam = 0 }) =>
      finpayApi.getConversationHistory(user!.userId, peerUserId!, pageParam, 20, token!),
    initialPageParam: 0,
    getNextPageParam: (lastPage) =>
      lastPage.number + 1 < lastPage.totalPages ? lastPage.number + 1 : undefined,
    enabled: Boolean(user && token && peerUserId),
  });

  const allTransactions = useMemo(() => {
    const pages = conversationQuery.data?.pages ?? [];
    const flat = pages.flatMap((p) => p.content);
    // Chronological order: oldest at top, newest at bottom
    return [...flat].reverse();
  }, [conversationQuery.data]);

  const peerInfo = useMemo(() => {
    const fromContact = contactsQuery.data?.find((c) => c.userId === peerUserId);
    const fromTx = allTransactions.find((t) => t.counterpartyName || t.counterpartyFinpayId);
    return {
      userId: peerUserId || '',
      fullName:
        statePeer?.fullName ||
        fromContact?.fullName ||
        fromTx?.counterpartyName ||
        'FinPay Contact',
      finpayId:
        statePeer?.finpayId ||
        fromContact?.finpayId ||
        fromTx?.counterpartyFinpayId ||
        null,
    };
  }, [statePeer, contactsQuery.data, allTransactions, peerUserId]);

  const groupedByDay = useMemo(() => {
    const groups: { label: string; items: WalletTransaction[] }[] = [];
    for (const tx of allTransactions) {
      const label = formatDayLabel(tx.timestamp);
      const last = groups[groups.length - 1];
      if (last && last.label === label) {
        last.items.push(tx);
      } else {
        groups.push({ label, items: [tx] });
      }
    }
    return groups;
  }, [allTransactions]);

  const sendMutation = useMutation({
    mutationFn: async () => {
      const numericAmount = Number(amountInput);
      return finpayApi.transfer(
        user!.userId,
        {
          ...(peerInfo.finpayId
            ? { recipientFinpayId: peerInfo.finpayId }
            : { recipientUserId: peerUserId }),
          amount: numericAmount,
          note: noteInput.trim() || undefined,
        },
        idempotencyKey,
        token!
      );
    },
    onSuccess: (res) => {
      setPayError(null);
      setReceipt(res);
      setPayStep('receipt');
      queryClient.invalidateQueries({ queryKey: ['balance', user?.userId] });
      queryClient.invalidateQueries({ queryKey: ['conversation', user?.userId, peerUserId] });
      queryClient.invalidateQueries({ queryKey: ['contacts', user?.userId] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
    },
    onError: (err) => {
      setPayError(err instanceof ApiError ? err.message : 'Payment could not be completed.');
    },
  });

  const openPaySheet = () => {
    setPayStep('form');
    setAmountInput('');
    setNoteInput('');
    setPayError(null);
    setReceipt(null);
    setIdempotencyKey(newIdempotencyKey());
    setPayOpen(true);
  };

  const closePaySheet = () => {
    setPayOpen(false);
    if (searchParams.get('pay')) {
      searchParams.delete('pay');
      setSearchParams(searchParams, { replace: true });
    }
  };

  const parsedAmount = Number(amountInput);
  const availableBalance = balanceQuery.data?.balance ?? 0;
  const isAmountValid =
    Number.isFinite(parsedAmount) && parsedAmount >= 0.01 && parsedAmount <= availableBalance;

  return (
    <div className="max-w-3xl mx-auto flex flex-col min-h-[calc(100vh-11rem)]">
      {/* Header */}
      <Card className="p-4 flex items-center justify-between gap-3 sticky top-16 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/people"
            aria-label="Back to People"
            className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold text-sm">
            {getInitials(peerInfo.fullName, peerInfo.finpayId)}
          </div>
          <div className="min-w-0">
            <h1 className="font-semibold truncate">{peerInfo.fullName}</h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              {peerInfo.finpayId || peerInfo.userId}
            </p>
          </div>
        </div>
        <Button size="sm" onClick={openPaySheet}>
          <Send className="h-3.5 w-3.5 mr-1.5" /> Pay
        </Button>
      </Card>

      {/* Timeline */}
      <div className="flex-1 py-6 space-y-6">
        {conversationQuery.hasNextPage && (
          <div className="flex justify-center">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => conversationQuery.fetchNextPage()}
              disabled={conversationQuery.isFetchingNextPage}
            >
              {conversationQuery.isFetchingNextPage ? 'Loading...' : 'Load older payments'}
            </Button>
          </div>
        )}

        {conversationQuery.isLoading ? (
          <div className="space-y-3">
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} className="h-24 w-2/3 rounded-2xl" />
            ))}
          </div>
        ) : allTransactions.length === 0 ? (
          <Card className="p-8 text-center space-y-2">
            <p className="font-medium">Start paying {peerInfo.fullName}</p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Your payments and notes with {peerInfo.finpayId || 'this person'} will appear here.
            </p>
          </Card>
        ) : (
          groupedByDay.map((group) => (
            <div key={group.label} className="space-y-3">
              <div className="flex justify-center">
                <span className="rounded-full bg-zinc-200/80 dark:bg-zinc-800/80 px-3 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  {group.label}
                </span>
              </div>

              {group.items.map((tx) => {
                const isSent = tx.transactionType === 'TRANSFER_SENT';
                const hasCustomNote =
                  tx.description &&
                  tx.description !== 'Transfer Sent' &&
                  tx.description !== 'Transfer Received';

                return (
                  <div
                    key={tx.id}
                    className={`flex ${isSent ? 'justify-end' : 'justify-start'}`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedTx(tx)}
                      className={`w-full max-w-[82%] sm:max-w-xs rounded-2xl p-4 text-left border transition-transform hover:scale-[1.01] cursor-pointer ${
                        isSent
                          ? 'bg-emerald-500/12 border-emerald-500/25 text-zinc-900 dark:text-zinc-100'
                          : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-1">
                        <span className="flex items-center gap-1 font-medium">
                          {isSent ? (
                            <>
                              <ArrowUpRight className="h-3.5 w-3.5 text-emerald-500" />
                              Paid
                            </>
                          ) : (
                            <>
                              <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-500" />
                              Received
                            </>
                          )}
                        </span>
                        <Badge variant="emerald">{tx.status || 'COMPLETED'}</Badge>
                      </div>

                      <div className="text-xl font-semibold tabular-nums">
                        {formatCurrency(tx.amount)}
                      </div>

                      {hasCustomNote && (
                        <p className="mt-1.5 text-sm text-zinc-700 dark:text-zinc-300 break-words">
                          &ldquo;{tx.description}&rdquo;
                        </p>
                      )}

                      <div className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {new Date(tx.timestamp).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {/* Sticky Pay Bar */}
      <div className="sticky bottom-16 lg:bottom-4 pt-3">
        <Card className="p-3 flex items-center justify-between gap-3 shadow-lg">
          <div className="text-xs text-zinc-500 dark:text-zinc-400 pl-1">
            Available:{' '}
            <span className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {formatCurrency(availableBalance)}
            </span>
          </div>
          <Button onClick={openPaySheet} className="px-6">
            <Send className="h-4 w-4 mr-2" />
            Pay {peerInfo.fullName}
          </Button>
        </Card>
      </div>

      {/* Payment Bottom Sheet / Modal */}
      {payOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Send Payment"
        >
          <Card className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500 font-semibold text-sm">
                  {getInitials(peerInfo.fullName, peerInfo.finpayId)}
                </div>
                <div>
                  <div className="font-semibold">{peerInfo.fullName}</div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    {peerInfo.finpayId || peerInfo.userId}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close payment modal"
                onClick={closePaySheet}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {payStep === 'form' && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="pay-amount" className="text-sm font-medium">
                    Amount (INR)
                  </label>
                  <Input
                    id="pay-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="0.00"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="text-lg font-semibold tabular-nums"
                  />
                  <div className="flex justify-between text-xs text-zinc-500">
                    <span>Wallet balance: {formatCurrency(availableBalance)}</span>
                    {parsedAmount > availableBalance && (
                      <span className="text-rose-500">Insufficient balance</span>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="pay-note" className="text-sm font-medium">
                    Note (optional)
                  </label>
                  <Input
                    id="pay-note"
                    type="text"
                    maxLength={240}
                    placeholder="Dinner split, rent, coffee..."
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                  />
                </div>

                <Button
                  className="w-full"
                  disabled={!isAmountValid}
                  onClick={() => {
                    setPayError(null);
                    setPayStep('confirm');
                  }}
                >
                  Review Payment
                </Button>
              </div>
            )}

            {payStep === 'confirm' && (
              <div className="space-y-4">
                <div className="rounded-xl bg-zinc-100 dark:bg-zinc-900 p-4 space-y-2.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Paying to</span>
                    <span className="font-medium">{peerInfo.finpayId || peerInfo.fullName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Amount</span>
                    <span className="text-lg font-semibold tabular-nums">
                      {formatCurrency(parsedAmount)}
                    </span>
                  </div>
                  {noteInput.trim() && (
                    <div className="flex justify-between gap-4">
                      <span className="text-zinc-500">Note</span>
                      <span className="font-medium text-right">{noteInput.trim()}</span>
                    </div>
                  )}
                </div>

                {payError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500"
                  >
                    {payError}
                  </div>
                )}

                <div className="flex gap-2.5">
                  <Button
                    variant="secondary"
                    className="flex-1"
                    disabled={sendMutation.isPending}
                    onClick={() => setPayStep('form')}
                  >
                    Back
                  </Button>
                  <Button
                    className="flex-1"
                    disabled={sendMutation.isPending}
                    onClick={() => sendMutation.mutate()}
                  >
                    {sendMutation.isPending
                      ? 'Sending...'
                      : `Confirm & Pay ${formatCurrency(parsedAmount)}`}
                  </Button>
                </div>
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                  <span>Protected against duplicate submissions</span>
                </div>
              </div>
            )}

            {payStep === 'receipt' && receipt && (
              <div className="space-y-4 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">Payment Sent</h2>
                  <p className="text-2xl font-bold tabular-nums mt-1">
                    {formatCurrency(receipt.amount)}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1">
                    to {receipt.recipientName || peerInfo.fullName} (
                    {receipt.recipientFinpayId || peerInfo.finpayId})
                  </p>
                </div>

                <div className="rounded-xl bg-zinc-100 dark:bg-zinc-900 p-3.5 text-xs space-y-1.5 text-left">
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Reference</span>
                    <span className="font-mono truncate max-w-[180px]">
                      {receipt.referenceId || receipt.transactionId}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-500">Remaining balance</span>
                    <span className="font-medium tabular-nums">
                      {formatCurrency(receipt.senderRemainingBalance)}
                    </span>
                  </div>
                </div>

                <Button className="w-full" onClick={closePaySheet}>
                  Done
                </Button>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Transaction Receipt Modal */}
      {selectedTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Transaction Receipt"
        >
          <Card className="w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Payment Receipt</h2>
              <button
                type="button"
                aria-label="Close receipt"
                onClick={() => setSelectedTx(null)}
                className="p-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="text-center py-2">
              <div className="text-2xl font-bold tabular-nums">
                {formatCurrency(selectedTx.amount)}
              </div>
              <Badge variant="emerald" className="mt-2">
                {selectedTx.status || 'COMPLETED'}
              </Badge>
            </div>
            <div className="rounded-xl bg-zinc-100 dark:bg-zinc-900 p-3.5 text-xs space-y-2">
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">Counterparty</span>
                <span className="font-medium text-right">
                  {selectedTx.counterpartyName || peerInfo.fullName}
                </span>
              </div>
              {(selectedTx.counterpartyFinpayId || peerInfo.finpayId) && (
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-500">FinPay ID</span>
                  <span className="font-medium">
                    {selectedTx.counterpartyFinpayId || peerInfo.finpayId}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">Date</span>
                <span>{formatDateTime(selectedTx.timestamp)}</span>
              </div>
              {selectedTx.description && (
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-500">Note</span>
                  <span className="text-right">{selectedTx.description}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">Reference</span>
                <span className="font-mono truncate max-w-[160px]">
                  {selectedTx.referenceId || selectedTx.id}
                </span>
              </div>
            </div>
            <Button variant="secondary" className="w-full" onClick={() => setSelectedTx(null)}>
              Close
            </Button>
          </Card>
        </div>
      )}
    </div>
  );
}
