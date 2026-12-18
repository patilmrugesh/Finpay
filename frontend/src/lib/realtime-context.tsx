import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Client, IMessage } from '@stomp/stompjs';
import { useQueryClient } from '@tanstack/react-query';
import { API_BASE_URL } from './api';
import { useAuth } from './auth-context';
import { formatCurrency } from './utils';

export type RealtimeStatus = 'connected' | 'reconnecting' | 'disconnected';

export interface RealtimeNotification {
  eventId: string;
  eventType: 'TRANSFER_COMPLETED' | 'DEPOSIT_COMPLETED' | 'WITHDRAWAL_COMPLETED' | string;
  senderUserId: string | null;
  recipientUserId: string | null;
  amount: number;
  currency: string;
  timestamp: string;
}

interface ToastItem {
  id: string;
  title: string;
  subtitle: string;
  peerUserId: string | null;
}

interface RealtimeContextValue {
  status: RealtimeStatus;
  lastEvent: RealtimeNotification | null;
  unreadCount: number;
  clearUnread: () => void;
  recentNotifications: RealtimeNotification[];
}

const RealtimeContext = createContext<RealtimeContextValue>({
  status: 'disconnected',
  lastEvent: null,
  unreadCount: 0,
  clearUnread: () => {},
  recentNotifications: [],
});

function toWsUrl(httpUrl: string): string {
  return httpUrl
    .replace(/^https:\/\//i, 'wss://')
    .replace(/^http:\/\//i, 'ws://')
    .replace(/\/+$/, '') + '/ws';
}

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { user, token, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<RealtimeStatus>('disconnected');
  const [lastEvent, setLastEvent] = useState<RealtimeNotification | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifications, setRecentNotifications] = useState<RealtimeNotification[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const retryAttemptRef = useRef(0);
  const hadConnectedOnceRef = useRef(false);
  const clientRef = useRef<Client | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const invalidateFinancialQueries = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['wallet'] });
    queryClient.invalidateQueries({ queryKey: ['balance'] });
    queryClient.invalidateQueries({ queryKey: ['contacts'] });
    queryClient.invalidateQueries({ queryKey: ['conversation'] });
    queryClient.invalidateQueries({ queryKey: ['transactions'] });
    queryClient.invalidateQueries({ queryKey: ['payments'] });
  }, [queryClient]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearUnread = useCallback(() => setUnreadCount(0), []);

  useEffect(() => {
    if (!isAuthenticated || !token || !user) {
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (clientRef.current) {
        void clientRef.current.deactivate();
        clientRef.current = null;
      }
      hadConnectedOnceRef.current = false;
      retryAttemptRef.current = 0;
      setStatus('disconnected');
      setToasts([]);
      setUnreadCount(0);
      return;
    }

    let cancelled = false;
    const wsUrl = toWsUrl(API_BASE_URL);

    const connectClient = () => {
      if (cancelled) return;

      const client = new Client({
        brokerURL: wsUrl,
        connectHeaders: {
          Authorization: `Bearer ${token}`,
        },
        reconnectDelay: 0, // Managed manually for bounded exponential backoff
        heartbeatIncoming: 10000,
        heartbeatOutgoing: 10000,
        onConnect: () => {
          if (cancelled) {
            void client.deactivate();
            return;
          }
          const isReconnect = hadConnectedOnceRef.current;
          hadConnectedOnceRef.current = true;
          retryAttemptRef.current = 0;
          setStatus('connected');

          if (isReconnect) {
            invalidateFinancialQueries();
          }

          client.subscribe('/user/queue/notifications', (msg: IMessage) => {
            try {
              const payload = JSON.parse(msg.body) as RealtimeNotification;
              if (payload.eventId && seenEventIdsRef.current.has(payload.eventId)) {
                return;
              }
              if (payload.eventId) {
                seenEventIdsRef.current.add(payload.eventId);
                if (seenEventIdsRef.current.size > 200) {
                  const first = seenEventIdsRef.current.values().next().value;
                  if (first) seenEventIdsRef.current.delete(first);
                }
              }

              setLastEvent(payload);
              setRecentNotifications((prev) => [payload, ...prev].slice(0, 20));
              invalidateFinancialQueries();

              const isIncomingTransfer =
                payload.eventType === 'TRANSFER_COMPLETED' &&
                payload.recipientUserId === user.userId;
              const isDeposit =
                payload.eventType === 'DEPOSIT_COMPLETED' &&
                payload.recipientUserId === user.userId;

              if (isIncomingTransfer || isDeposit) {
                setUnreadCount((c) => c + 1);
                const toastId = payload.eventId || `${Date.now()}`;
                const amountText = formatCurrency(payload.amount, payload.currency || 'INR');
                setToasts((prev) => [
                  {
                    id: toastId,
                    title: isIncomingTransfer ? `Received ${amountText}` : `Added ${amountText}`,
                    subtitle: isIncomingTransfer
                      ? 'Money arrived in your wallet'
                      : 'Wallet balance updated',
                    peerUserId: isIncomingTransfer ? payload.senderUserId : null,
                  },
                  ...prev.slice(0, 2),
                ]);
                window.setTimeout(() => dismissToast(toastId), 5000);
              }
            } catch {
              // Ignore malformed notification frame
            }
          });
        },
        onStompError: () => {
          if (!cancelled) {
            scheduleReconnect();
          }
        },
        onWebSocketClose: () => {
          if (!cancelled) {
            scheduleReconnect();
          }
        },
      });

      const scheduleReconnect = () => {
        if (cancelled) return;
        setStatus('reconnecting');
        if (clientRef.current) {
          void clientRef.current.deactivate();
          clientRef.current = null;
        }
        const attempt = retryAttemptRef.current;
        const delayMs = Math.min(1000 * Math.pow(2, attempt), 15000);
        retryAttemptRef.current = Math.min(attempt + 1, 5);

        if (reconnectTimerRef.current !== null) {
          window.clearTimeout(reconnectTimerRef.current);
        }
        reconnectTimerRef.current = window.setTimeout(() => {
          if (!cancelled) {
            connectClient();
          }
        }, delayMs);
      };

      clientRef.current = client;
      client.activate();
    };

    connectClient();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (clientRef.current) {
        void clientRef.current.deactivate();
        clientRef.current = null;
      }
    };
  }, [isAuthenticated, token, user, invalidateFinancialQueries, dismissToast]);

  return (
    <RealtimeContext.Provider
      value={{
        status,
        lastEvent,
        unreadCount,
        clearUnread,
        recentNotifications,
      }}
    >
      {children}

      {/* Incoming Payment Toasts */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-4 right-4 z-50 flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)]"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              role="status"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#162033] shadow-lg p-3.5 flex items-start justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#172033] dark:text-slate-100">
                  {toast.title}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {toast.subtitle}
                </p>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(toast.id)}
                className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  return useContext(RealtimeContext);
}
