import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  AtSign,
  CheckCircle2,
  Moon,
  QrCode,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Wallet,
} from 'lucide-react';
import { useTheme } from '@/lib/theme-context';
import { Badge, Button, Card } from '@/components/ui/primitives';

const PREVIEW_TABS = [
  {
    id: 'send',
    label: 'Send',
    title: 'Instant payments with notes',
    subtitle: 'Send to alice@finpay or any FinPay ID in two taps.',
    amount: '₹1,250.00',
    tag: 'To aarav@finpay · "Weekend trip"',
  },
  {
    id: 'receive',
    label: 'Receive',
    title: 'Your personal FinPay QR',
    subtitle: 'Share your FinPay ID or QR code so anyone can pay you.',
    amount: '₹2,400.00',
    tag: 'From meera@finpay · "Design work"',
  },
  {
    id: 'manage',
    label: 'Manage',
    title: 'Every rupee accounted for',
    subtitle: 'Track incoming and outgoing payments in clean timelines.',
    amount: '₹18,450.00',
    tag: 'Available simulated balance',
  },
] as const;

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<(typeof PREVIEW_TABS)[number]>(PREVIEW_TABS[0]);

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090b] text-zinc-900 dark:text-zinc-100">
      {/* Navbar */}
      <header className="border-b border-zinc-200 dark:border-zinc-800/80 bg-white/80 dark:bg-[#09090b]/85 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-zinc-950 font-bold text-sm">
              FP
            </span>
            <span>FinPay</span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <Button variant="ghost" size="sm" aria-label="Toggle theme" onClick={toggleTheme}>
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Link to="/auth">
              <Button variant="ghost" size="sm">
                Sign in
              </Button>
            </Link>
            <Link to="/auth?mode=register">
              <Button size="sm">
                Get started <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-16 pb-20 lg:pt-24 lg:pb-24">
        <div className="grid lg:grid-cols-12 gap-12 items-center">
          <motion.div
            initial={{ opacity: 1, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            className="lg:col-span-7 space-y-6"
          >
            <Badge variant="emerald">
              <Sparkles className="h-3.5 w-3.5 mr-1 inline" />
              Personal Digital Wallet · Simulated Demo
            </Badge>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight leading-[1.08]">
              Your money.{' '}
              <span className="text-emerald-500">Your way.</span>
            </h1>

            <p className="text-base sm:text-lg text-zinc-600 dark:text-zinc-400 max-w-xl leading-relaxed">
              Send, receive and manage your money effortlessly. All in one beautifully simple wallet.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link to="/auth?mode=register">
                <Button size="lg">
                  Create free account <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/auth">
                <Button variant="secondary" size="lg">
                  Sign in to wallet
                </Button>
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-4 text-sm text-zinc-500 dark:text-zinc-400">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Unique @finpay handle
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                QR scan &amp; pay
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                Instant receipts
              </span>
            </div>
          </motion.div>

          {/* Interactive Wallet Preview */}
          <motion.div
            initial={{ opacity: 1, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            className="lg:col-span-5"
          >
            <Card className="p-6 space-y-5 shadow-xl border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Sample Wallet</div>
                  <div className="text-sm font-medium text-emerald-600 dark:text-emerald-400">
                    alex@finpay
                  </div>
                </div>
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-500">
                  <Wallet className="h-4 w-4" />
                </div>
              </div>

              <div className="grid grid-cols-3 rounded-xl bg-zinc-100 dark:bg-zinc-900 p-1">
                {PREVIEW_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      activeTab.id === tab.id
                        ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                        : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="rounded-2xl bg-zinc-900 dark:bg-zinc-950 text-white p-5 space-y-3 border border-zinc-800">
                <div className="text-xs text-zinc-400">{activeTab.title}</div>
                <div className="text-3xl font-semibold tabular-nums">{activeTab.amount}</div>
                <div className="flex items-center gap-2 text-xs text-emerald-400">
                  {activeTab.id === 'send' ? (
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  ) : activeTab.id === 'receive' ? (
                    <ArrowDownLeft className="h-3.5 w-3.5" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  )}
                  <span>{activeTab.tag}</span>
                </div>
              </div>

              <p className="text-xs text-zinc-500 dark:text-zinc-400">{activeTab.subtitle}</p>
            </Card>
          </motion.div>
        </div>
      </section>

      {/* Consumer Benefits */}
      <section className="border-t border-zinc-200 dark:border-zinc-800/80 bg-white/60 dark:bg-[#0c0c0f]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              Built for everyday payments
            </h2>
            <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400">
              No long account numbers to memorize. Just pick a FinPay ID, confirm the amount, and pay with confidence.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            <Card className="p-6 space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
                <AtSign className="h-5 w-5" />
              </div>
              <h3 className="font-semibold">Simple FinPay IDs</h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Claim a memorable handle like <span className="font-medium text-zinc-900 dark:text-zinc-200">you@finpay</span> so friends can find and pay you without sharing private details.
              </p>
            </Card>

            <Card className="p-6 space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
                <Send className="h-5 w-5" />
              </div>
              <h3 className="font-semibold">Payment Conversations</h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                See every payment you&apos;ve sent or received with a person in one chronological timeline, complete with notes and instant receipts.
              </p>
            </Card>

            <Card className="p-6 space-y-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
                <QrCode className="h-5 w-5" />
              </div>
              <h3 className="font-semibold">Scan &amp; Receive</h3>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Download or share your personal FinPay QR code, or scan a friend&apos;s code and verify their name before you confirm.
              </p>
            </Card>
          </div>
        </div>
      </section>

      {/* Security & Disclosure */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
        <Card className="p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-emerald-500 text-sm font-medium">
              <ShieldCheck className="h-4 w-4" />
              <span>Always confirmed by you</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight">
              No accidental taps. No surprise transfers.
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Every transfer shows the verified recipient name and FinPay ID and requires your explicit confirmation before any simulated funds move.
            </p>
          </div>
          <Link to="/auth?mode=register" className="shrink-0">
            <Button size="lg">
              Open your wallet <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </Card>
      </section>

      {/* Footer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800/80 py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500 dark:text-zinc-400">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-zinc-900 dark:text-zinc-200">FinPay</span>
            <span>· Modern money. Engineered for reliability.</span>
          </div>
          <p className="text-center sm:text-right">
            FinPay is a demonstration application using simulated money. Not a licensed bank or real payment provider.
          </p>
        </div>
      </footer>
    </div>
  );
}
