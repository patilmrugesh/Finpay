import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Background,
  Controls,
  Edge,
  Node,
  ReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Play, RefreshCw } from 'lucide-react';
import { finpayApi } from '@/lib/api';
import { useTheme } from '@/lib/theme-context';
import { Badge, Button, Card } from '@/components/ui/primitives';

interface ArchNodeDetail {
  id: string;
  label: string;
  port: string;
  role: string;
  guarantees: string;
}

const ARCH_DETAILS: Record<string, ArchNodeDetail> = {
  gateway: {
    id: 'gateway',
    label: 'api-gateway',
    port: ':8083',
    role: 'Single public perimeter (Spring Cloud Gateway WebMVC)',
    guarantees: 'HMAC-JWT validation, case-insensitive header stripping, Redis Lua per-user/IP rate limiting + Resilience4j fallback, CircuitBreaker.',
  },
  auth: {
    id: 'auth',
    label: 'auth-service',
    port: ':8082',
    role: 'Identity & JWT issuance',
    guarantees: 'BCrypt password hashing, Flyway-managed finpay_auth_db, HMAC-SHA384 JWTs.',
  },
  payment: {
    id: 'payment',
    label: 'payment-service',
    port: ':8086',
    role: 'Payment orchestration & reconciliation',
    guarantees: '(user, op, key) SHA-256 idempotency, stale IN_PROGRESS recovery, bounded Feign timeouts (2s/3s), PENDING_RECONCILIATION scheduler.',
  },
  wallet: {
    id: 'wallet',
    label: 'wallet-service',
    port: ':8084',
    role: 'Authoritative ledger & Transactional Outbox',
    guarantees: 'Deterministic UUID-ordered SELECT ... FOR UPDATE locks, BigDecimal(19,4) CHECK constraints, outbox_events (FOR UPDATE SKIP LOCKED).',
  },
  audit: {
    id: 'audit',
    label: 'audit-service',
    port: ':8087',
    role: 'Immutable compliance log consumer',
    guarantees: 'Idempotent Kafka consumer on wallet-transactions (unique event_id) + DLT error handler.',
  },
  notification: {
    id: 'notification',
    label: 'notification-service',
    port: ':8085',
    role: 'Alerting consumer',
    guarantees: 'Redis SETNX deduplication (7-day TTL) + DLT error handler.',
  },
  postgres: {
    id: 'postgres',
    label: 'PostgreSQL 16',
    port: '4 DBs',
    role: 'Database-per-service persistence',
    guarantees: 'finpay_auth_db, finpay_wallet_db, finpay_payment_db, finpay_audit_db with Flyway + ddl-auto: validate.',
  },
  kafka: {
    id: 'kafka',
    label: 'Apache Kafka 3.9.0',
    port: ':9092',
    role: 'KRaft event broker',
    guarantees: 'At-least-once delivery of versioned TransactionCompletedEvent (schemaVersion=1) with DLT.',
  },
  redis: {
    id: 'redis',
    label: 'Redis 7',
    port: ':6379',
    role: 'Rate limiting & notification dedup',
    guarantees: 'Atomic Lua fixed-window counters; fail-open to Resilience4j local rate limiter on outage.',
  },
};

const INITIAL_NODES: Node[] = [
  { id: 'gateway', position: { x: 260, y: 20 }, data: { label: 'API Gateway (:8083)' } },
  { id: 'auth', position: { x: 40, y: 140 }, data: { label: 'Auth Service (:8082)' } },
  { id: 'payment', position: { x: 260, y: 140 }, data: { label: 'Payment Service (:8086)' } },
  { id: 'wallet', position: { x: 480, y: 140 }, data: { label: 'Wallet Service (:8084)' } },
  { id: 'redis', position: { x: 40, y: 260 }, data: { label: 'Redis 7 (:6379)' } },
  { id: 'postgres', position: { x: 260, y: 260 }, data: { label: 'PostgreSQL 16 (4 DBs)' } },
  { id: 'kafka', position: { x: 480, y: 260 }, data: { label: 'Kafka 3.9.0 (KRaft)' } },
  { id: 'audit', position: { x: 370, y: 370 }, data: { label: 'Audit Service (:8087)' } },
  { id: 'notification', position: { x: 580, y: 370 }, data: { label: 'Notification Service (:8085)' } },
];

const INITIAL_EDGES: Edge[] = [
  { id: 'e-gw-auth', source: 'gateway', target: 'auth', animated: true },
  { id: 'e-gw-pay', source: 'gateway', target: 'payment', animated: true },
  { id: 'e-gw-wal', source: 'gateway', target: 'wallet', animated: true },
  { id: 'e-gw-red', source: 'gateway', target: 'redis' },
  { id: 'e-pay-wal', source: 'payment', target: 'wallet', label: 'OpenFeign + CB' },
  { id: 'e-pay-pg', source: 'payment', target: 'postgres' },
  { id: 'e-wal-pg', source: 'wallet', target: 'postgres' },
  { id: 'e-wal-kaf', source: 'wallet', target: 'kafka', label: 'Outbox' },
  { id: 'e-kaf-aud', source: 'kafka', target: 'audit' },
  { id: 'e-kaf-not', source: 'kafka', target: 'notification' },
];

const HISTORICAL_BENCHMARKS = [
  { workload: 'Balance (50 VU)', rps: 6884, p95ms: 9.74 },
  { workload: 'Paged Hist (100 VU)', rps: 4982, p95ms: 27.70 },
  { workload: 'Mixed R/W (50 VU)', rps: 3946, p95ms: 18.87 },
  { workload: 'P2P Xfer (25 VU)', rps: 2899, p95ms: 11.81 },
  { workload: 'Withdraw (25 VU)', rps: 2635, p95ms: 12.83 },
];

const LIFECYCLE_STEPS = [
  '1. Gateway validates JWT, strips spoofed headers, enforces Redis Lua rate limit.',
  '2. Payment Service acquires (user, op, key, sha256) IN_PROGRESS lock in PostgreSQL.',
  '3. Payment Service calls Wallet Service via OpenFeign (2s connect / 3s read, CircuitBreaker).',
  '4. Wallet Service acquires SELECT ... FOR UPDATE lock, updates balance, writes WalletTransaction & OutboxEvent atomically.',
  '5. OutboxPublisher polls FOR UPDATE SKIP LOCKED, awaits Kafka ack, marks PUBLISHED.',
  '6. Audit & Notification consumers process wallet-transactions idempotently.',
];

export default function EngineeringConsolePage() {
  const { theme } = useTheme();
  const [selectedId, setSelectedId] = useState<string>('gateway');
  const [simStep, setSimStep] = useState<number>(0);

  const telemetryQuery = useQuery({
    queryKey: ['telemetry', 'overview'],
    queryFn: finpayApi.getTelemetryOverview,
    refetchInterval: 5000,
    retry: false,
  });

  const t = telemetryQuery.data;
  const selected = ARCH_DETAILS[selectedId] ?? ARCH_DETAILS.gateway;

  const advanceSimulation = () => {
    setSimStep((s) => (s + 1) % LIFECYCLE_STEPS.length);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Engineering Console</h1>
            <Badge variant="emerald">Live Telemetry + Verified Benchmarks</Badge>
          </div>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Interactive architecture topology, sanitized live health/outbox telemetry, and Phase 3 k6 results.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => telemetryQuery.refetch()}>
          <RefreshCw className={`h-4 w-4 ${telemetryQuery.isFetching ? 'animate-spin' : ''}`} />
          Poll Telemetry
        </Button>
      </div>

      {/* Live Telemetry Summary */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Services UP</span>
            <Badge variant="emerald">LIVE</Badge>
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">
            {t
              ? `${Object.values(t.services).filter((s) => s === 'UP').length} / ${
                  Object.keys(t.services).length
                }`
              : 'Unavailable'}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Redis: {t?.infrastructure.redis ?? 'Unavailable'} · Postgres:{' '}
            {t?.infrastructure.postgres ?? 'Unavailable'}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Outbox Published</span>
            <Badge variant="emerald">LIVE</Badge>
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">
            {t && t.walletTelemetry !== 'Unavailable'
              ? t.walletTelemetry.outboxPublished.toLocaleString()
              : 'Unavailable'}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Pending:{' '}
            {t && t.walletTelemetry !== 'Unavailable' ? t.walletTelemetry.outboxPending : 'Unavailable'} ·
            Failed:{' '}
            {t && t.walletTelemetry !== 'Unavailable' ? t.walletTelemetry.outboxFailed : 'Unavailable'}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Payment Reconciliation</span>
            <Badge variant="emerald">LIVE</Badge>
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">
            {t && t.paymentTelemetry !== 'Unavailable'
              ? `${t.paymentTelemetry.pendingReconciliation} pending`
              : 'Unavailable'}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Success:{' '}
            {t && t.paymentTelemetry !== 'Unavailable' ? t.paymentTelemetry.successPayments : 'Unavailable'}{' '}
            / Total:{' '}
            {t && t.paymentTelemetry !== 'Unavailable' ? t.paymentTelemetry.totalPayments : 'Unavailable'}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between text-xs text-zinc-500">
            <span>Rate Limiter</span>
            <Badge variant="emerald">LIVE</Badge>
          </div>
          <div className="mt-2 text-lg font-semibold font-mono-code">
            {t ? t.rateLimiter.backend : 'Unavailable'}
          </div>
          <div className="mt-1 text-xs text-zinc-500">
            Auth: {t ? `${t.rateLimiter.authLimitPer10s}/10s` : '—'} · Pay:{' '}
            {t ? `${t.rateLimiter.paymentLimitPer10s}/10s` : '—'}
          </div>
        </Card>
      </div>

      {/* React Flow Architecture + Node Inspector */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Interactive Microservices Topology</h2>
            <span className="text-xs text-zinc-500">Click any node to inspect</span>
          </div>
          <div className="h-[420px] rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 overflow-hidden">
            <ReactFlow
              nodes={INITIAL_NODES}
              edges={INITIAL_EDGES}
              colorMode={theme}
              fitView
              onNodeClick={(_, node) => setSelectedId(node.id)}
            >
              <Background />
              <Controls />
            </ReactFlow>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <Badge variant="indigo">{selected.port}</Badge>
              <span className="text-xs text-zinc-500">
                Health: {t?.services[selected.label] ?? 'Inspecting'}
              </span>
            </div>
            <h3 className="text-lg font-semibold font-mono-code">{selected.label}</h3>
            <p className="text-sm font-medium text-emerald-500">{selected.role}</p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {selected.guarantees}
            </p>
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-indigo-400" />
                Transaction Lifecycle
              </h3>
              <Badge variant="neutral">SIMULATED</Badge>
            </div>
            <div className="space-y-2">
              {LIFECYCLE_STEPS.map((txt, i) => (
                <div
                  key={txt}
                  className={`rounded-lg border px-3 py-2 text-xs transition-colors ${
                    i === simStep
                      ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-medium'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-500'
                  }`}
                >
                  {txt}
                </div>
              ))}
            </div>
            <Button size="sm" variant="secondary" className="w-full" onClick={advanceSimulation}>
              <Play className="h-3.5 w-3.5" />
              Step Lifecycle Simulation ({simStep + 1}/{LIFECYCLE_STEPS.length})
            </Button>
          </Card>
        </div>
      </div>

      {/* Historical Verified Benchmark Chart */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Measured Throughput (k6)</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Historical benchmark recorded on Apple M5 (10 cores, 16 GB RAM) against Docker Compose stack.
            </p>
          </div>
          <Badge variant="indigo">HISTORICAL BENCHMARK</Badge>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={HISTORICAL_BENCHMARKS}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" opacity={0.4} />
              <XAxis dataKey="workload" tick={{ fontSize: 12, fill: '#a1a1aa' }} />
              <YAxis tick={{ fontSize: 12, fill: '#a1a1aa' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#111114',
                  borderColor: '#27272a',
                  borderRadius: '8px',
                  color: '#fafafa',
                }}
              />
              <Bar
                dataKey="rps"
                fill="#10b981"
                radius={[6, 6, 0, 0]}
                name="Requests / sec"
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}
