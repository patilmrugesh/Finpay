import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Download, Search, X } from 'lucide-react';
import { finpayApi, PaymentResponse, WalletTransaction } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatCurrency, formatDateTime } from '@/lib/utils';
import { Badge, Button, Card, Input, Skeleton } from '@/components/ui/primitives';

export default function TransactionsPage() {
  const { user, token } = useAuth();
  const [tab, setTab] = useState<'wallet' | 'payments'>('wallet');
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [selectedTx, setSelectedTx] = useState<WalletTransaction | null>(null);
  const [selectedPay, setSelectedPay] = useState<PaymentResponse | null>(null);

  const walletQuery = useQuery({
    queryKey: ['wallet', 'paged', user?.userId, page],
    queryFn: () => finpayApi.getTransactionsPaged(user!.userId, page, 20, token!),
    enabled: Boolean(user && token && tab === 'wallet'),
  });

  const paymentQuery = useQuery({
    queryKey: ['payments', 'paged', user?.userId, page],
    queryFn: () => finpayApi.getPaymentHistoryPaged(page, 20, token!),
    enabled: Boolean(user && token && tab === 'payments'),
  });

  const filteredWallet = useMemo(() => {
    const items = walletQuery.data?.content ?? [];
    return items.filter((tx) => {
      const matchesType = typeFilter === 'ALL' || tx.transactionType === typeFilter;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        tx.id.toLowerCase().includes(q) ||
        (tx.referenceId ?? '').toLowerCase().includes(q) ||
        (tx.description ?? '').toLowerCase().includes(q);
      return matchesType && matchesSearch;
    });
  }, [walletQuery.data, typeFilter, search]);

  const filteredPayments = useMemo(() => {
    const items = paymentQuery.data?.content ?? [];
    return items.filter((p) => {
      const matchesStatus = typeFilter === 'ALL' || p.status === typeFilter;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.paymentId.toLowerCase().includes(q) ||
        p.externalTransactionReference.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [paymentQuery.data, typeFilter, search]);

  const exportCsv = () => {
    const rows =
      tab === 'wallet'
        ? [
            ['id', 'type', 'amount', 'referenceId', 'description', 'timestamp'],
            ...filteredWallet.map((t) => [
              t.id,
              t.transactionType,
              String(t.amount),
              t.referenceId ?? '',
              (t.description ?? '').replace(/"/g, '""'),
              t.timestamp,
            ]),
          ]
        : [
            ['paymentId', 'status', 'amount', 'method', 'reference', 'timestamp'],
            ...filteredPayments.map((p) => [
              p.paymentId,
              p.status,
              String(p.amount),
              p.paymentMethod,
              p.externalTransactionReference,
              String(p.timestamp),
            ]),
          ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finpay-${tab}-page-${page + 1}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeData = tab === 'wallet' ? walletQuery.data : paymentQuery.data;
  const isLoading = tab === 'wallet' ? walletQuery.isLoading : paymentQuery.isLoading;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Transaction Explorer</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Server-side paginated ledger and payment history. Filters apply to the currently loaded page.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={exportCsv}>
          <Download className="h-4 w-4" />
          Export Page CSV
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="grid grid-cols-2 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-1 w-full sm:w-72">
          <button
            type="button"
            onClick={() => {
              setTab('wallet');
              setPage(0);
              setTypeFilter('ALL');
            }}
            className={`rounded-md py-1.5 text-sm font-medium cursor-pointer ${
              tab === 'wallet'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-500'
            }`}
          >
            Wallet Ledger
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('payments');
              setPage(0);
              setTypeFilter('ALL');
            }}
            className={`rounded-md py-1.5 text-sm font-medium cursor-pointer ${
              tab === 'payments'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-500'
            }`}
          >
            Payments
          </button>
        </div>

        <div className="flex gap-2 flex-1 sm:max-w-md">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-3 h-4 w-4 text-zinc-400" />
            <Input
              placeholder="Filter current page by ID or ref..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter by type or status"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-10 rounded-lg border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 text-sm"
          >
            <option value="ALL">All</option>
            {tab === 'wallet' ? (
              <>
                <option value="DEPOSIT">DEPOSIT</option>
                <option value="WITHDRAWAL">WITHDRAWAL</option>
                <option value="TRANSFER_SENT">TRANSFER_SENT</option>
                <option value="TRANSFER_RECEIVED">TRANSFER_RECEIVED</option>
              </>
            ) : (
              <>
                <option value="SUCCESS">SUCCESS</option>
                <option value="PENDING_RECONCILIATION">PENDING_RECONCILIATION</option>
                <option value="FAILED">FAILED</option>
              </>
            )}
          </select>
        </div>
      </div>

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4].map((n) => (
              <Skeleton key={n} className="h-12 w-full" />
            ))}
          </div>
        ) : (tab === 'wallet' ? filteredWallet.length === 0 : filteredPayments.length === 0) ? (
          <div className="p-12 text-center text-sm text-zinc-500 dark:text-zinc-400">
            No records found on this page.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 text-xs uppercase text-zinc-500">
                <tr>
                  <th className="px-4 py-3">{tab === 'wallet' ? 'Type' : 'Method'}</th>
                  <th className="px-4 py-3">{tab === 'wallet' ? 'Description' : 'Status'}</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/80">
                {tab === 'wallet'
                  ? filteredWallet.map((tx) => {
                      const isCredit =
                        tx.transactionType === 'DEPOSIT' || tx.transactionType === 'TRANSFER_RECEIVED';
                      return (
                        <tr
                          key={tx.id}
                          onClick={() => setSelectedTx(tx)}
                          className="hover:bg-zinc-50 dark:hover:bg-zinc-900/60 cursor-pointer"
                        >
                          <td className="px-4 py-3">
                            <Badge variant={isCredit ? 'emerald' : 'indigo'}>{tx.transactionType}</Badge>
                          </td>
                          <td className="px-4 py-3 max-w-xs">
                            <div className="truncate font-medium">
                              {tx.counterpartyName
                                ? `${tx.transactionType === 'TRANSFER_SENT' ? 'To' : 'From'} ${tx.counterpartyName}`
                                : tx.description || '—'}
                            </div>
                            {(tx.counterpartyFinpayId || (tx.counterpartyName && tx.description)) && (
                              <div className="text-xs text-zinc-500 truncate">
                                {tx.counterpartyFinpayId}
                                {tx.counterpartyFinpayId && tx.description ? ' · ' : ''}
                                {tx.description}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono-code text-xs text-zinc-500">
                            {tx.referenceId || tx.id.slice(0, 8)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-semibold tabular-nums ${
                              isCredit ? 'text-emerald-500' : ''
                            }`}
                          >
                            {isCredit ? '+' : '-'}
                            {formatCurrency(tx.amount)}
                          </td>
                          <td className="px-4 py-3 text-right text-xs text-zinc-500">
                            {formatDateTime(tx.timestamp)}
                          </td>
                        </tr>
                      );
                    })
                  : filteredPayments.map((p) => (
                      <tr
                        key={p.paymentId}
                        onClick={() => setSelectedPay(p)}
                        className="hover:bg-zinc-50 dark:hover:bg-zinc-900/60 cursor-pointer"
                      >
                        <td className="px-4 py-3 font-medium">{p.paymentMethod}</td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              p.status === 'SUCCESS'
                                ? 'emerald'
                                : p.status === 'PENDING_RECONCILIATION'
                                ? 'amber'
                                : 'rose'
                            }
                          >
                            {p.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-mono-code text-xs text-zinc-500">
                          {p.externalTransactionReference}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">
                          {formatCurrency(p.amount, p.currency)}
                        </td>
                        <td className="px-4 py-3 text-right text-xs text-zinc-500">
                          {formatDateTime(p.timestamp)}
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        <div className="flex items-center justify-between border-t border-zinc-200 dark:border-zinc-800 px-4 py-3 text-xs text-zinc-500">
          <span>
            Page {(activeData?.number ?? 0) + 1} of {Math.max(activeData?.totalPages ?? 1, 1)} ·{' '}
            {activeData?.totalElements ?? 0} total records
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!activeData || page + 1 >= activeData.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </Card>

      {/* Detail Drawer */}
      {(selectedTx || selectedPay) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white dark:bg-[#111114] border-l border-zinc-200 dark:border-zinc-800 p-6 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Transaction Receipt</h2>
                <button
                  type="button"
                  aria-label="Close receipt drawer"
                  onClick={() => {
                    setSelectedTx(null);
                    setSelectedPay(null);
                  }}
                  className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {selectedTx && (
                <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 text-sm">
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-zinc-500">ID</span>
                    <span className="font-mono-code text-xs break-all text-right">{selectedTx.id}</span>
                  </div>
                  <div className="p-3 flex justify-between">
                    <span className="text-zinc-500">Type</span>
                    <Badge variant="emerald">{selectedTx.transactionType}</Badge>
                  </div>
                  <div className="p-3 flex justify-between">
                    <span className="text-zinc-500">Amount</span>
                    <span className="font-semibold tabular-nums">{formatCurrency(selectedTx.amount)}</span>
                  </div>
                  {(selectedTx.counterpartyName || selectedTx.counterpartyFinpayId) && (
                    <div className="p-3 flex justify-between gap-4">
                      <span className="text-zinc-500">Counterparty</span>
                      <span className="text-right font-medium">
                        {selectedTx.counterpartyName || 'FinPay Contact'}
                        {selectedTx.counterpartyFinpayId ? ` (${selectedTx.counterpartyFinpayId})` : ''}
                      </span>
                    </div>
                  )}
                  {selectedTx.description && (
                    <div className="p-3 flex justify-between gap-4">
                      <span className="text-zinc-500">Note</span>
                      <span className="text-right">{selectedTx.description}</span>
                    </div>
                  )}
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-zinc-500">Reference ID</span>
                    <span className="font-mono-code text-xs break-all text-right">
                      {selectedTx.referenceId || '—'}
                    </span>
                  </div>
                  <div className="p-3 flex justify-between">
                    <span className="text-zinc-500">Timestamp</span>
                    <span>{formatDateTime(selectedTx.timestamp)}</span>
                  </div>
                </div>
              )}
              {selectedPay && (
                <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 text-sm">
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-zinc-500">Payment ID</span>
                    <span className="font-mono-code text-xs break-all text-right">{selectedPay.paymentId}</span>
                  </div>
                  <div className="p-3 flex justify-between">
                    <span className="text-zinc-500">Status</span>
                    <Badge variant={selectedPay.status === 'SUCCESS' ? 'emerald' : 'amber'}>
                      {selectedPay.status}
                    </Badge>
                  </div>
                  <div className="p-3 flex justify-between">
                    <span className="text-zinc-500">Method</span>
                    <span>{selectedPay.paymentMethod}</span>
                  </div>
                  <div className="p-3 flex justify-between">
                    <span className="text-zinc-500">Amount</span>
                    <span className="font-semibold tabular-nums">
                      {formatCurrency(selectedPay.amount, selectedPay.currency)}
                    </span>
                  </div>
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-zinc-500">External Ref</span>
                    <span className="font-mono-code text-xs">{selectedPay.externalTransactionReference}</span>
                  </div>
                  <div className="p-3 flex justify-between">
                    <span className="text-zinc-500">Timestamp</span>
                    <span>{formatDateTime(selectedPay.timestamp)}</span>
                  </div>
                </div>
              )}
            </div>
            <Button
              variant="outline"
              onClick={() => {
                setSelectedTx(null);
                setSelectedPay(null);
              }}
            >
              Close
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
