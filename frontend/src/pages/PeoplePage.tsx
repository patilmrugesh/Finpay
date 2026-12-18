import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, AtSign, ChevronRight, QrCode, Search, UserCheck, Users } from 'lucide-react';
import { ApiError, ContactSummary, PublicUser, finpayApi } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatCurrency, formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Card, Input, Skeleton } from '@/components/ui/primitives';

function getInitials(name: string | null | undefined, fallback?: string | null): string {
  const source = (name || fallback || 'FP').trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function normalizeHandle(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';
  return trimmed.includes('@') ? trimmed : `${trimmed}@finpay`;
}

export default function PeoplePage() {
  const { user, token } = useAuth();
  const navigate = useNavigate();
  const [searchInput, setSearchInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupResult, setLookupResult] = useState<PublicUser | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const contactsQuery = useQuery({
    queryKey: ['contacts', user?.userId],
    queryFn: () => finpayApi.getRecentContacts(user!.userId, token!),
    enabled: Boolean(user && token),
  });

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const normalized = normalizeHandle(searchInput);
    if (!normalized) return;

    setSearching(true);
    setLookupError(null);
    setLookupResult(null);
    try {
      const found = await finpayApi.lookupByFinpayId(normalized, token);
      if (found.userId === user?.userId) {
        setLookupError("That's your own FinPay ID. Use Receive Money to share it with others.");
      } else {
        setLookupResult(found);
      }
    } catch (err) {
      setLookupError(err instanceof ApiError ? err.message : 'Unable to find that FinPay ID.');
    } finally {
      setSearching(false);
    }
  };

  const openConversation = (peer: { userId: string; fullName: string | null; finpayId: string | null }, openPay = false) => {
    navigate(`/people/${peer.userId}${openPay ? '?pay=1' : ''}`, {
      state: { peer },
    });
  };

  const contacts = contactsQuery.data ?? [];

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">People & Payments</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Find anyone by their FinPay ID or continue a payment conversation.
          </p>
        </div>
        <Link to="/receive?tab=scan">
          <Button variant="secondary" size="sm">
            <QrCode className="h-4 w-4 mr-1.5" /> Scan QR to Pay
          </Button>
        </Link>
      </div>

      {/* Exact FinPay ID Search */}
      <Card className="p-5 space-y-4">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <AtSign className="absolute left-3 top-3 h-4 w-4 text-zinc-400" />
            <Input
              aria-label="Search by FinPay ID"
              placeholder="Enter FinPay ID (e.g. bob@finpay)"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9 lowercase"
            />
          </div>
          <Button type="submit" disabled={searching || !searchInput.trim()}>
            <Search className="h-4 w-4 mr-1.5" />
            {searching ? 'Finding...' : 'Find Person'}
          </Button>
        </form>

        {lookupError && (
          <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-600 dark:text-rose-400">
            {lookupError}
          </div>
        )}

        {lookupResult && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#2457E7]/30 bg-blue-50/70 dark:bg-blue-950/30 p-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#2457E7]/15 text-[#2457E7] dark:text-blue-300 font-semibold text-sm">
                {getInitials(lookupResult.fullName, lookupResult.finpayId)}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-medium truncate">
                  <span>{lookupResult.fullName}</span>
                  <UserCheck className="h-4 w-4 text-[#2457E7] shrink-0" />
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {lookupResult.finpayId}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button size="sm" onClick={() => openConversation(lookupResult, true)}>
                Pay
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => openConversation(lookupResult, false)}
              >
                Open
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Recent Contacts */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
            Recent Contacts
          </h2>
          {contacts.length > 0 && <Badge variant="neutral">{contacts.length} people</Badge>}
        </div>

        {contactsQuery.isLoading ? (
          <div className="space-y-2.5">
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} className="h-20 w-full rounded-xl" />
            ))}
          </div>
        ) : contacts.length === 0 ? (
          <Card className="p-8 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-900">
              <Users className="h-6 w-6 text-zinc-400" />
            </div>
            <div className="space-y-1">
              <p className="font-medium">No payment conversations yet</p>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                Search for a friend&apos;s FinPay ID above or scan their QR code to start sending money.
              </p>
            </div>
          </Card>
        ) : (
          <Card className="divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {contacts.map((contact: ContactSummary) => {
              const isSent = contact.lastTransactionType === 'TRANSFER_SENT';
              return (
                <button
                  key={contact.userId}
                  type="button"
                  onClick={() =>
                    openConversation({
                      userId: contact.userId,
                      fullName: contact.fullName,
                      finpayId: contact.finpayId,
                    })
                  }
                  className="w-full flex items-center justify-between gap-3 p-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#2457E7]/10 text-[#2457E7] dark:bg-blue-950/60 dark:text-blue-300 font-semibold text-sm">
                      {getInitials(contact.fullName, contact.finpayId)}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-medium truncate">
                        {contact.fullName || 'FinPay Contact'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {contact.finpayId || 'Legacy contact'}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                        {isSent ? (
                          <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                        <span className="truncate">
                          {isSent ? 'You sent' : 'Received'} {formatCurrency(contact.lastAmount)}
                          {contact.lastNote &&
                          contact.lastNote !== 'Transfer Sent' &&
                          contact.lastNote !== 'Transfer Received'
                            ? ` · "${contact.lastNote}"`
                            : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-slate-400 hidden sm:inline">
                      {formatRelativeTime(contact.lastTimestamp)}
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </div>
                </button>
              );
            })}
          </Card>
        )}
      </div>
    </div>
  );
}
