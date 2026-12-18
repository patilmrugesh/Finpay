import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  Database,
  ExternalLink,
  Lock,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { useTheme } from '@/lib/theme-context';
import { Badge, Button, Card } from '@/components/ui/primitives';

const ARCH_LAYERS = [
  {
    id: 'gateway',
    title: 'API Gateway (:8083)',
    desc: 'HMAC-JWT validation, case-insensitive header spoofing protection, atomic Redis Lua per-user/IP rate limiting, and Resilience4j circuit breakers.',
  },
  {
    id: 'ledger',
    title: 'Wallet & Payment Core',
    desc: 'Deterministic UUID-ordered SELECT ... FOR UPDATE locks, BigDecimal(19,4) ledger, SHA-256 idempotency, and PENDING_RECONCILIATION recovery.',
  },
  {
    id: 'outbox',
    title: 'Transactional Outbox + Kafka',
    desc: 'PostgreSQL outbox_events (FOR UPDATE SKIP LOCKED) guaranteeing zero phantom events on rollback, with at-least-once Kafka 3.9.0 & DLT consumers.',
  },
];

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const [activeLayer, setActiveLayer] = useState(ARCH_LAYERS[0]);

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100">
      {/* Top Navbar */}
      <header className="border-b border-zinc-200 dark:border-zinc-800/80 bg-white/80 dark:bg-[#09090b]/85 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950 font-bold text-sm">
              FP
            </span>
            <span>FinPay</span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link to="/console" className="hidden sm:inline-flex">
              <Button variant="ghost" size="sm">
                <Activity className="h-4 w-4" />
                Engineering Console
              </Button>
            </Link>
            <a
              href="https://github.com/patilmrugesh/Finpay"
              target="_blank"
              rel="noreferrer"
              className="hidden md:inline-flex"
            >
              <Button variant="ghost" size="sm">
                GitHub
                <ExternalLink className="h-3.5 w-3.5" />
              </Button>
            </a>
            <Button
              variant="outline"
              size="sm"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Link to="/auth">
              <Button size="sm">Launch App</Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-16 pb-14 lg:pt-24 lg:pb-20">
        <div className="grid lg:grid-cols-12 gap-10 items-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="lg:col-span-7 space-y-6"
          >
            <Badge variant="emerald">Java 21 · Spring Boot 4.1.1 · PostgreSQL · Kafka · Redis</Badge>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight leading-[1.08]">
              Modern money.{' '}
              <span className="text-emerald-500">Engineered for reliability.</span>
            </h1>
            <p className="text-base sm:text-lg text-zinc-600 dark:text-zinc-400 max-w-2xl leading-relaxed">
              FinPay is a 6-service distributed digital wallet and payment platform built to
              demonstrate deadlock-free concurrency, user-scoped idempotency, Transactional Outbox
              event delivery, and real-world fault recovery.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/auth">
                <Button size="lg">
                  Create Wallet / Sign In
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/console">
                <Button variant="outline" size="lg">
                  <Activity className="h-4 w-4 text-emerald-500" />
                  Open Engineering Console
                </Button>
              </Link>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Disclosure: FinPay is an educational distributed-systems portfolio project using
              simulated payments. It is not a licensed bank or real payment processor.
            </p>
          </motion.div>

          {/* Interactive Product Preview */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="lg:col-span-5"
          >
            <Card className="p-5 sm:p-6 space-y-4 border-zinc-200 dark:border-zinc-800 shadow-xl shadow-black/5 dark:shadow-black/40">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-500 uppercase tracking-wider">
                  Interactive Architecture Preview
                </span>
                <Badge variant="indigo">6 Microservices</Badge>
              </div>
              <div className="space-y-2">
                {ARCH_LAYERS.map((layer) => (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setActiveLayer(layer)}
                    className={`w-full text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                      activeLayer.id === layer.id
                        ? 'border-emerald-500/50 bg-emerald-500/10'
                        : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <div className="text-sm font-semibold">{layer.title}</div>
                    <div className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">{layer.desc}</div>
                  </button>
                ))}
              </div>
            </Card>
          </motion.div>
        </div>
      </section>

      {/* Verified Engineering Achievements */}
      <section className="border-y border-zinc-200 dark:border-zinc-800/80 bg-white dark:bg-[#0c0c0f]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <div className="text-3xl font-bold tabular-nums text-emerald-500">6,884 req/s</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Measured balance reads (50 VUs, p95 9.74ms, Apple M5 k6)
            </div>
          </div>
          <div>
            <div className="text-3xl font-bold tabular-nums text-emerald-500">2,899 tx/s</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Concurrent P2P transfers (25 VUs, 0 deadlocks across 1.16M+ commits)
            </div>
          </div>
          <div>
            <div className="text-3xl font-bold tabular-nums text-indigo-400">170× faster</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Outbox polling via partial index (121.3ms → 0.71ms)
            </div>
          </div>
          <div>
            <div className="text-3xl font-bold tabular-nums text-indigo-400">28 / 28</div>
            <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Self-contained JUnit + Testcontainers Postgres &amp; Redis tests
            </div>
          </div>
        </div>
      </section>

      {/* Security & Reliability Highlights */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="grid md:grid-cols-3 gap-6">
          <Card className="p-6 space-y-2.5">
            <Lock className="h-5 w-5 text-emerald-500" />
            <h2 className="text-base font-semibold">Perimeter &amp; Ownership Security</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Gateway strips spoofed identity headers case-insensitively, injects signed user context,
              and downstream services enforce strict wallet ownership (403 on mismatch).
            </p>
          </Card>
          <Card className="p-6 space-y-2.5">
            <RefreshCw className="h-5 w-5 text-emerald-500" />
            <h2 className="text-base font-semibold">Idempotency &amp; Reconciliation</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Requests are scoped by (user, operation, key) with SHA-256 payload hashes. Uncertain
              timeouts transition to PENDING_RECONCILIATION rather than blind failure.
            </p>
          </Card>
          <Card className="p-6 space-y-2.5">
            <Database className="h-5 w-5 text-indigo-400" />
            <h2 className="text-base font-semibold">Flyway + Transactional Outbox</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Every persistent service runs Flyway with Hibernate validate, DB CHECK constraints, and
              at-least-once Kafka publishing via FOR UPDATE SKIP LOCKED.
            </p>
          </Card>
        </div>
      </section>

      <footer className="border-t border-zinc-200 dark:border-zinc-800/80 py-8 px-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
        FinPay · Educational Distributed Systems Portfolio · Built with Java 21, Spring Boot 4,
        PostgreSQL, Kafka, Redis &amp; React.
      </footer>
    </div>
  );
}
