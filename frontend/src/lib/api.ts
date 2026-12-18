export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || 'http://localhost:8083';

export class ApiError extends Error {
  status: number;
  error: string;
  validationErrors?: Record<string, string>;

  constructor(status: number, error: string, message: string, validationErrors?: Record<string, string>) {
    super(message);
    this.status = status;
    this.error = error;
    this.validationErrors = validationErrors;
  }
}

export interface AuthResponse {
  token: string;
  userId: string;
  email: string;
  fullName: string;
  finpayId: string;
  role: string;
}

export interface FinpayIdAvailability {
  finpayId: string;
  available: boolean;
  reason: string | null;
}

export interface PublicUser {
  userId: string;
  fullName: string;
  finpayId: string;
}

export interface ContactSummary {
  userId: string;
  fullName: string | null;
  finpayId: string | null;
  lastAmount: number;
  lastTransactionType: TransactionType;
  lastNote: string | null;
  lastTimestamp: string;
}

export interface BalanceResponse {
  balance: number;
  currency: string;
}

export type TransactionType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER_SENT' | 'TRANSFER_RECEIVED';

export interface WalletTransaction {
  id: string;
  transactionType: TransactionType;
  amount: number;
  counterpartyId: string | null;
  counterpartyUserId: string | null;
  counterpartyName: string | null;
  counterpartyFinpayId: string | null;
  description: string | null;
  referenceId: string | null;
  status: string;
  timestamp: string;
}

export interface TransactionActionResponse {
  transactionId: string;
  amount: number;
  transactionType: string;
  newBalance: number;
  timestamp: string;
}

export interface TransferResponse {
  transactionId: string;
  senderUserId: string;
  recipientUserId: string;
  recipientName: string | null;
  recipientFinpayId: string | null;
  amount: number;
  senderRemainingBalance: number;
  note: string | null;
  referenceId: string | null;
  status: string;
  timestamp: string;
}

export type PaymentMethod = 'CREDIT_CARD' | 'DEBIT_CARD' | 'UPI' | 'NET_BANKING';
export type PaymentStatus = 'INITIATED' | 'PROCESSING' | 'PENDING_RECONCILIATION' | 'SUCCESS' | 'FAILED';

export interface PaymentResponse {
  paymentId: string;
  userId: string;
  amount: number;
  currency: string;
  paymentMethod: PaymentMethod;
  status: PaymentStatus;
  externalTransactionReference: string;
  failureReason: string | null;
  timestamp: string | number[];
}

export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

export interface TelemetryOverview {
  timestamp: string;
  services: Record<string, string>;
  infrastructure: {
    redis: string;
    postgres: string;
  };
  walletTelemetry:
    | {
        outboxPending: number;
        outboxPublished: number;
        outboxFailed: number;
        totalWallets: number;
        totalTransactions: number;
      }
    | 'Unavailable';
  paymentTelemetry:
    | {
        totalPayments: number;
        pendingReconciliation: number;
        successPayments: number;
        failedPayments: number;
      }
    | 'Unavailable';
  rateLimiter: {
    backend: string;
    authLimitPer10s: number;
    paymentLimitPer10s: number;
  };
}

let onUnauthorizedCallback: (() => void) | null = null;
export function setUnauthorizedHandler(cb: () => void) {
  onUnauthorizedCallback = cb;
}

const FRIENDLY_STATUS_MESSAGES: Record<number, string> = {
  401: 'Your session has expired or is invalid. Please sign in again.',
  403: 'You do not have permission to access this resource.',
  409: 'Duplicate or conflicting operation detected.',
  429: 'Rate limit exceeded. Please wait a few seconds before retrying.',
  503: 'Service temporarily unavailable. Your balance has not been modified.',
};

async function request<T>(
  path: string,
  options: RequestInit & { token?: string | null; skipAuthRedirect?: boolean } = {}
): Promise<T> {
  const { token, skipAuthRedirect, headers, ...rest } = options;
  const reqHeaders = new Headers(headers);
  if (!reqHeaders.has('Content-Type') && rest.body) {
    reqHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    reqHeaders.set('Authorization', `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: reqHeaders,
    });
  } catch {
    throw new ApiError(503, 'Network Error', 'Unable to reach FinPay API Gateway.');
  }

  if (res.status === 401 && !skipAuthRedirect && onUnauthorizedCallback) {
    onUnauthorizedCallback();
  }

  const text = await res.text();
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    const serverMsg =
      (parsed?.message as string) ||
      FRIENDLY_STATUS_MESSAGES[res.status] ||
      `Request failed with HTTP ${res.status}`;
    const errTitle = (parsed?.error as string) || `HTTP ${res.status}`;
    const valErrs = parsed?.validationErrors as Record<string, string> | undefined;
    throw new ApiError(res.status, errTitle, serverMsg, valErrs);
  }

  return parsed as T;
}

export const finpayApi = {
  register: (body: { fullName: string; email: string; finpayId: string; password: string }) =>
    request<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuthRedirect: true,
    }),

  login: (body: { email: string; password: string }) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuthRedirect: true,
    }),

  checkFinpayIdAvailability: (finpayId: string) =>
    request<FinpayIdAvailability>(
      `/api/users/availability?finpayId=${encodeURIComponent(finpayId)}`,
      { skipAuthRedirect: true }
    ),

  lookupByFinpayId: (finpayId: string, token: string) =>
    request<PublicUser>(
      `/api/users/lookup?finpayId=${encodeURIComponent(finpayId)}`,
      { token }
    ),

  getMe: (token: string) =>
    request<AuthResponse>('/api/users/me', { token }),

  getBalance: (userId: string, token: string) =>
    request<BalanceResponse>(`/api/wallet/${userId}/balance`, { token }),

  getTransactions: (userId: string, token: string) =>
    request<WalletTransaction[]>(`/api/wallet/${userId}/transactions`, { token }),

  getTransactionsPaged: (userId: string, page: number, size: number, token: string) =>
    request<PageResponse<WalletTransaction>>(
      `/api/wallet/${userId}/transactions/paged?page=${page}&size=${size}`,
      { token }
    ),

  withdraw: (
    userId: string,
    body: { amount: number; description?: string },
    idempotencyKey: string,
    token: string
  ) =>
    request<TransactionActionResponse>(`/api/wallet/${userId}/withdraw`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(body),
      token,
    }),

  transfer: (
    userId: string,
    body: {
      recipientUserId?: string;
      recipientFinpayId?: string;
      amount: number;
      note?: string;
      description?: string;
    },
    idempotencyKey: string,
    token: string
  ) =>
    request<TransferResponse>(`/api/wallet/${userId}/transfer`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(body),
      token,
    }),

  getRecentContacts: (userId: string, token: string) =>
    request<ContactSummary[]>(`/api/wallet/${userId}/contacts`, { token }),

  getConversationHistory: (
    userId: string,
    peerUserId: string,
    page: number,
    size: number,
    token: string
  ) =>
    request<PageResponse<WalletTransaction>>(
      `/api/wallet/${userId}/conversations/${peerUserId}?page=${page}&size=${size}`,
      { token }
    ),

  chargePayment: (
    body: { amount: number; currency: string; paymentMethod: PaymentMethod },
    idempotencyKey: string,
    token: string
  ) =>
    request<PaymentResponse>('/api/payments/charge', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(body),
      token,
    }),

  getPaymentHistoryPaged: (page: number, size: number, token: string) =>
    request<PageResponse<PaymentResponse>>(
      `/api/payments/history/paged?page=${page}&size=${size}`,
      { token }
    ),

  getTelemetryOverview: () => request<TelemetryOverview>('/api/telemetry/overview'),
};
