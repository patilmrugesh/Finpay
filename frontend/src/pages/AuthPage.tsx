import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AtSign, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck, User, XCircle } from 'lucide-react';
import { ApiError, FinpayIdAvailability, finpayApi } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Badge, Button, Card, Input } from '@/components/ui/primitives';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const registerSchema = loginSchema.extend({
  fullName: z.string().min(2, 'Full name must be at least 2 characters'),
  finpayId: z
    .string()
    .min(3, 'FinPay ID must be at least 3 characters')
    .max(32, 'FinPay ID is too long')
    .regex(
      /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,22}[a-zA-Z0-9](@finpay)?$/i,
      'Use 3–24 letters, numbers, dots, underscores, or hyphens'
    ),
});

type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerSchema>;

function normalizeFinpayHandle(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';
  return trimmed.includes('@') ? trimmed : `${trimmed}@finpay`;
}

export default function AuthPage() {
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [availability, setAvailability] = useState<FinpayIdAvailability | null>(null);
  const [checkingId, setCheckingId] = useState(false);

  const { setSession, sessionExpiredMessage, clearExpiredMessage } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/dashboard';

  const loginForm = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const registerForm = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', finpayId: '', password: '' },
  });

  const watchedFinpayId = registerForm.watch('finpayId');

  useEffect(() => {
    if (mode !== 'register') return;
    const raw = (watchedFinpayId || '').trim();
    if (raw.length < 3) {
      setAvailability(null);
      return;
    }
    const timer = setTimeout(async () => {
      setCheckingId(true);
      try {
        const res = await finpayApi.checkFinpayIdAvailability(normalizeFinpayHandle(raw));
        setAvailability(res);
      } catch {
        setAvailability(null);
      } finally {
        setCheckingId(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [watchedFinpayId, mode]);

  const handleLogin = async (values: LoginValues) => {
    setServerError(null);
    clearExpiredMessage();
    try {
      const auth = await finpayApi.login(values);
      setSession(auth);
      navigate(from, { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Sign-in failed. Please try again.');
    }
  };

  const handleRegister = async (values: RegisterValues) => {
    setServerError(null);
    clearExpiredMessage();
    try {
      const auth = await finpayApi.register({
        fullName: values.fullName,
        email: values.email,
        finpayId: normalizeFinpayHandle(values.finpayId),
        password: values.password,
      });
      setSession(auth);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Registration failed. Please try again.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-zinc-50 dark:bg-[#09090b] px-4 py-12">
      <Link to="/" className="mb-8 flex items-center gap-2.5 font-semibold text-lg tracking-tight">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-zinc-950 font-bold">
          FP
        </span>
        <span>FinPay</span>
      </Link>

      <Card className="w-full max-w-md p-6 sm:p-8 space-y-6">
        <div className="space-y-2 text-center">
          <Badge variant="emerald">Simulated Digital Wallet</Badge>
          <h1 className="text-2xl font-semibold tracking-tight">
            {mode === 'login' ? 'Welcome back' : 'Create your FinPay account'}
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {mode === 'login'
              ? 'Send, receive, and manage your money effortlessly.'
              : 'Choose your unique FinPay ID and start in seconds.'}
          </p>
        </div>

        <div className="grid grid-cols-2 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setServerError(null);
            }}
            className={`rounded-md py-2 text-sm font-medium transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setServerError(null);
            }}
            className={`rounded-md py-2 text-sm font-medium transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-xs'
                : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            Register
          </button>
        </div>

        {(sessionExpiredMessage || serverError) && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-600 dark:text-rose-400"
          >
            {serverError || sessionExpiredMessage}
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={loginForm.handleSubmit(handleLogin)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="text-sm font-medium">
                Email
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 h-4 w-4 text-zinc-400" />
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  className="pl-9"
                  {...loginForm.register('email')}
                />
              </div>
              {loginForm.formState.errors.email && (
                <p className="text-xs text-rose-500">{loginForm.formState.errors.email.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="text-sm font-medium">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-4 w-4 text-zinc-400" />
                <Input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="pl-9 pr-10"
                  {...loginForm.register('password')}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-2.5 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {loginForm.formState.errors.password && (
                <p className="text-xs text-rose-500">{loginForm.formState.errors.password.message}</p>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={loginForm.formState.isSubmitting}>
              {loginForm.formState.isSubmitting ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>
        ) : (
          <form onSubmit={registerForm.handleSubmit(handleRegister)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="reg-name" className="text-sm font-medium">
                Full Name
              </label>
              <div className="relative">
                <User className="absolute left-3 top-3 h-4 w-4 text-zinc-400" />
                <Input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Aarav Sharma"
                  className="pl-9"
                  {...registerForm.register('fullName')}
                />
              </div>
              {registerForm.formState.errors.fullName && (
                <p className="text-xs text-rose-500">{registerForm.formState.errors.fullName.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reg-finpay-id" className="text-sm font-medium">
                FinPay ID
              </label>
              <div className="relative flex items-center">
                <AtSign className="absolute left-3 h-4 w-4 text-zinc-400" />
                <Input
                  id="reg-finpay-id"
                  type="text"
                  autoComplete="username"
                  placeholder="yourname"
                  className="pl-9 pr-20 lowercase"
                  {...registerForm.register('finpayId')}
                />
                <span className="absolute right-3 text-xs font-medium text-zinc-400 select-none">
                  @finpay
                </span>
              </div>
              {checkingId && (
                <p className="text-xs text-zinc-500 flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" /> Checking availability...
                </p>
              )}
              {!checkingId && availability && (
                <p
                  className={`text-xs flex items-center gap-1 ${
                    availability.available ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {availability.available ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {availability.finpayId} is available
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3.5 w-3.5" />
                      {availability.reason || 'Unavailable'}
                    </>
                  )}
                </p>
              )}
              {registerForm.formState.errors.finpayId && (
                <p className="text-xs text-rose-500">{registerForm.formState.errors.finpayId.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reg-email" className="text-sm font-medium">
                Email
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 h-4 w-4 text-zinc-400" />
                <Input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  className="pl-9"
                  {...registerForm.register('email')}
                />
              </div>
              {registerForm.formState.errors.email && (
                <p className="text-xs text-rose-500">{registerForm.formState.errors.email.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reg-password" className="text-sm font-medium">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-4 w-4 text-zinc-400" />
                <Input
                  id="reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Minimum 6 characters"
                  className="pl-9 pr-10"
                  {...registerForm.register('password')}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-2.5 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {registerForm.formState.errors.password && (
                <p className="text-xs text-rose-500">{registerForm.formState.errors.password.message}</p>
              )}
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={registerForm.formState.isSubmitting || (availability !== null && !availability.available)}
            >
              {registerForm.formState.isSubmitting ? 'Creating account...' : 'Create Account'}
            </Button>
          </form>
        )}

        <div className="flex items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 pt-2 border-t border-zinc-200 dark:border-zinc-800">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          <span>Demonstration app — simulated money only.</span>
        </div>
      </Card>
    </div>
  );
}
