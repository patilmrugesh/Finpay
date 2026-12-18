import { Link } from 'react-router-dom';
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
  Sun,
} from 'lucide-react';
import { useTheme } from '@/lib/theme-context';
import { Button, Card } from '@/components/ui/primitives';

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#0F172A] text-[#172033] dark:text-slate-100">
      {/* Header */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#162033]/95 backdrop-blur-xs sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2457E7] text-white font-bold text-sm">
              FP
            </span>
            <span className="text-base">FinPay</span>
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
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-14 pb-16 lg:pt-20 lg:pb-24">
        <div className="grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight leading-[1.12] text-[#172033] dark:text-white">
              Money made simple.
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-lg leading-relaxed">
              Send, receive and manage your money in one convenient wallet.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to="/auth?mode=register">
                <Button size="lg">
                  Get started <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/auth">
                <Button variant="outline" size="lg">
                  Sign in
                </Button>
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-2 text-sm text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#2457E7]" />
                Personal @finpay ID
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#2457E7]" />
                Instant QR payments
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#2457E7]" />
                Live payment updates
              </span>
            </div>
          </div>

          {/* Clean Consumer Wallet & Conversation Preview */}
          <div className="lg:col-span-6">
            <Card className="p-6 space-y-5 shadow-md">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Wallet Balance</div>
                  <div className="text-2xl font-semibold tabular-nums mt-0.5">₹18,450.00</div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500 dark:text-slate-400">FinPay ID</div>
                  <div className="text-xs font-medium text-[#2457E7] dark:text-blue-400 mt-0.5">
                    alex@finpay
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Recent conversation · Aarav Sharma
                </div>

                <div className="flex justify-start">
                  <div className="rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-2.5 max-w-[78%] space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Received</span>
                    </div>
                    <div className="text-base font-semibold tabular-nums">₹650.00</div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">Dinner split</div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <div className="rounded-xl bg-[#2457E7] text-white px-4 py-2.5 max-w-[78%] space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs text-blue-100">
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      <span>Paid</span>
                    </div>
                    <div className="text-base font-semibold tabular-nums">₹1,250.00</div>
                    <div className="text-xs text-blue-100">Weekend cab share</div>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* Consumer Benefits */}
      <section className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#162033]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 space-y-10">
          <div className="max-w-xl space-y-2">
            <h2 className="text-2xl font-semibold tracking-tight">Designed for everyday payments</h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
              Everything you need to pay friends, track shared expenses, and manage your wallet.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            <div className="space-y-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#2457E7]/10 text-[#2457E7] dark:text-blue-400">
                <AtSign className="h-5 w-5" />
              </div>
              <h3 className="font-semibold">Pay by FinPay ID</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Choose a simple handle like you@finpay so people can find and pay you without sharing private details.
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#2457E7]/10 text-[#2457E7] dark:text-blue-400">
                <Send className="h-5 w-5" />
              </div>
              <h3 className="font-semibold">Clear payment timelines</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                View every payment with a person in a single chronological conversation with notes and instant updates.
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#2457E7]/10 text-[#2457E7] dark:text-blue-400">
                <QrCode className="h-5 w-5" />
              </div>
              <h3 className="font-semibold">QR codes &amp; receipts</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Share your QR code to receive money or scan a friend&apos;s code and confirm their details before paying.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 py-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#2457E7]" />
            <span className="font-semibold text-[#172033] dark:text-slate-200">FinPay</span>
            <span>· Simulated consumer wallet</span>
          </div>
          <p className="text-center sm:text-right">
            FinPay is a demonstration application using simulated money. It is not a licensed bank or real payment processor.
          </p>
        </div>
      </footer>
    </div>
  );
}
