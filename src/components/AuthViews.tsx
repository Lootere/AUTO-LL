import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Download, KeyRound, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { PortalSettings } from '../domain/types';

interface AuthViewsProps {
  settings: PortalSettings;
  onCustomerAuth: (token: string) => void;
  onAdminAuth: (token: string) => void;
  onOpenPackageExplorer: () => void;
}

type AuthTab = 'login' | 'register' | 'forgot' | 'admin';

export function AuthViews({
  settings,
  onCustomerAuth,
  onAdminAuth,
  onOpenPackageExplorer,
}: AuthViewsProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  // Customer Login
  const [loginMobile, setLoginMobile] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Customer Register
  const [regName, setRegName] = useState('');
  const [regMobile, setRegMobile] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');

  // Forgot Password
  const [forgotMobile, setForgotMobile] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');

  // Admin
  const [adminNeedsSetup, setAdminNeedsSetup] = useState(false);
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('');

  useEffect(() => {
    apiRequest<{ needsSetup: boolean; username: string }>('/api/admin/auth/status')
      .then((res) => {
        setAdminNeedsSetup(res.needsSetup);
        setAdminUsername(res.username || 'admin');
      })
      .catch(() => {});
  }, []);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string }>('/api/auth/login', {
        method: 'POST',
        body: { mobile: loginMobile, password: loginPassword },
      });
      onCustomerAuth(res.token);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoCustomer() {
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string }>('/api/auth/demo-preview', { method: 'POST' });
      onCustomerAuth(res.token);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string }>('/api/auth/register', {
        method: 'POST',
        body: {
          fullName: regName,
          mobile: regMobile,
          email: regEmail,
          password: regPassword,
          confirmPassword: regConfirm,
        },
      });
      onCustomerAuth(res.token);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotRequest(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: { action: 'request', mobile: forgotMobile },
      });
      setNotice(res.message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotReset(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: { action: 'reset', token: resetToken, newPassword: resetNewPass },
      });
      setNotice(res.message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const endpoint = adminNeedsSetup ? '/api/admin/auth/claim' : '/api/admin/auth/login';
      const res = await apiRequest<{ token: string }>(endpoint, {
        method: 'POST',
        body: { username: adminUsername, password: adminPassword },
      });
      onAdminAuth(res.token);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#070D1A] text-slate-100 flex flex-col">
      <header className="border-b border-slate-800/80 bg-[#0B1222]/90 backdrop-blur px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-8">
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            {settings.siteName}
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-300">
            <button type="button" onClick={() => setTab('login')} className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Customer Sign In
            </button>
            <button type="button" onClick={() => setTab('register')} className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Register
            </button>
            <button type="button" onClick={() => setTab('admin')} className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Admin Console
            </button>
            <button type="button" onClick={onOpenPackageExplorer} className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              PHP cPanel Source
            </button>
          </nav>
          <a
            href="/api/package/download"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PHP ZIP</span>
          </a>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 grid lg:grid-cols-12 gap-10 items-center">
        <section className="lg:col-span-6 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-blue-400">
              Learner Licence Automation &amp; Wallet Ledger
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-white leading-tight text-balance">
              Dedicated LL Exam Apply and Password Reset Service Portal
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              Built for cPanel shared hosting with PHP 8.2+ and MySQL InnoDB transaction locking, server-side UPI payment verification, automatic failure refunds, and live screenshot delivery.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="surface-glass rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-400">LL Exam Apply</div>
              <div className="text-2xl font-bold font-mono-num text-white">
                ₹{settings.llExamPrice.toFixed(2)}
              </div>
              <div className="text-xs text-slate-400">Encrypted photo &amp; DOB handling · Auto-refund on failure</div>
            </div>
            <div className="surface-glass rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-400">Password Reset</div>
              <div className="text-2xl font-bold font-mono-num text-white">
                ₹{settings.passwordResetPrice.toFixed(2)}
              </div>
              <div className="text-xs text-slate-400">Provider-verified operation · Instant wallet ledger</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleDemoCustomer}
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white transition-colors"
            >
              <span>Open Sample Customer Dashboard</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenPackageExplorer}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200 transition-colors"
            >
              <span>Inspect PHP &amp; MySQL Files</span>
            </button>
          </div>
        </section>

        <section className="lg:col-span-6">
          <div className="surface-glass rounded-2xl p-6 sm:p-8 max-w-md mx-auto">
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-900/90 rounded-lg border border-slate-800 mb-6">
              {(['login', 'register', 'forgot', 'admin'] as AuthTab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTab(t);
                    setError('');
                    setNotice('');
                  }}
                  className={`py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    tab === t ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t === 'login' ? 'Sign In' : t === 'register' ? 'Register' : t === 'forgot' ? 'Recovery' : 'Admin'}
                </button>
              ))}
            </div>

            {error && (
              <div role="alert" className="mb-4 rounded-lg bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300">
                {error}
              </div>
            )}
            {notice && (
              <div className="mb-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-300">
                {notice}
              </div>
            )}

            {tab === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">Customer Sign In</h2>
                  <p className="text-xs text-slate-400 mt-0.5">Sign in with mobile number and password (no OTP required)</p>
                </div>
                <div>
                  <label htmlFor="login-mobile" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Mobile Number
                  </label>
                  <input
                    id="login-mobile"
                    type="tel"
                    required
                    maxLength={10}
                    placeholder="10-digit mobile number"
                    value={loginMobile}
                    onChange={(e) => setLoginMobile(e.target.value)}
                    className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2.5 text-sm text-white font-mono-num focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="login-pass" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Password
                  </label>
                  <input
                    id="login-pass"
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white transition-colors"
                >
                  <Lock className="w-4 h-4" />
                  <span>{busy ? 'Signing In...' : 'Sign In'}</span>
                </button>
              </form>
            )}

            {tab === 'register' && (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">Create Account</h2>
                  <p className="text-xs text-slate-400 mt-0.5">Unique mobile registration with instant wallet creation</p>
                </div>
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                  <input id="reg-name" type="text" required value={regName} onChange={(e) => setRegName(e.target.value)} className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2 text-sm text-white" />
                </div>
                <div>
                  <label htmlFor="reg-mobile" className="block text-xs font-medium text-slate-300 mb-1">Mobile Number</label>
                  <input id="reg-mobile" type="tel" required maxLength={10} placeholder="e.g. 9876543211" value={regMobile} onChange={(e) => setRegMobile(e.target.value)} className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2 text-sm text-white font-mono-num" />
                </div>
                <div>
                  <label htmlFor="reg-email" className="block text-xs font-medium text-slate-300 mb-1">Email (Optional)</label>
                  <input id="reg-email" type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2 text-sm text-white" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-pass" className="block text-xs font-medium text-slate-300 mb-1">Password</label>
                    <input id="reg-pass" type="password" required minLength={8} value={regPassword} onChange={(e) => setRegPassword(e.target.value)} className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2 text-sm text-white" />
                  </div>
                  <div>
                    <label htmlFor="reg-conf" className="block text-xs font-medium text-slate-300 mb-1">Confirm</label>
                    <input id="reg-conf" type="password" required minLength={8} value={regConfirm} onChange={(e) => setRegConfirm(e.target.value)} className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2 text-sm text-white" />
                  </div>
                </div>
                <button type="submit" disabled={busy} className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white">
                  <UserPlus className="w-4 h-4" />
                  <span>{busy ? 'Creating Account...' : 'Create Customer Account'}</span>
                </button>
              </form>
            )}

            {tab === 'forgot' && (
              <div className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">Password Recovery</h2>
                  <p className="text-xs text-slate-400 mt-0.5">Time-limited SHA-256 token or admin-assisted reset</p>
                </div>
                <form onSubmit={handleForgotRequest} className="space-y-3">
                  <div>
                    <label htmlFor="fg-mobile" className="block text-xs text-slate-300 mb-1">Registered Mobile Number</label>
                    <input id="fg-mobile" type="tel" required value={forgotMobile} onChange={(e) => setForgotMobile(e.target.value)} className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2 text-sm text-white font-mono-num" />
                  </div>
                  <button type="submit" disabled={busy} className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2 text-sm font-semibold text-white">
                    Request Recovery Token
                  </button>
                </form>
                <form onSubmit={handleForgotReset} className="space-y-3 pt-3 border-t border-slate-800">
                  <div>
                    <label htmlFor="fg-token" className="block text-xs text-slate-300 mb-1">Recovery Token</label>
                    <input id="fg-token" type="text" required value={resetToken} onChange={(e) => setResetToken(e.target.value)} className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2 text-sm text-white font-mono-num" />
                  </div>
                  <div>
                    <label htmlFor="fg-newpass" className="block text-xs text-slate-300 mb-1">New Password (Min 8 chars)</label>
                    <input id="fg-newpass" type="password" required minLength={8} value={resetNewPass} onChange={(e) => setResetNewPass(e.target.value)} className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2 text-sm text-white" />
                  </div>
                  <button type="submit" disabled={busy} className="w-full rounded-lg bg-slate-800 hover:bg-slate-700 py-2 text-sm font-semibold text-white">
                    Apply New Password
                  </button>
                </form>
              </div>
            )}

            {tab === 'admin' && (
              <form onSubmit={handleAdminSubmit} className="space-y-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">
                    {adminNeedsSetup ? 'Initial Admin Setup' : 'Admin Console Login'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {adminNeedsSetup
                      ? 'Set your first-run administrator password to lock and claim the console.'
                      : 'Protected administrator sign in (username & password only)'}
                  </p>
                </div>
                <div>
                  <label htmlFor="adm-user" className="block text-xs font-medium text-slate-300 mb-1.5">Username</label>
                  <input
                    id="adm-user"
                    type="text"
                    required
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label htmlFor="adm-pass" className="block text-xs font-medium text-slate-300 mb-1.5">
                    {adminNeedsSetup ? 'Choose Admin Password (Min 8 chars)' : 'Admin Password'}
                  </label>
                  <input
                    id="adm-pass"
                    type="password"
                    required
                    minLength={adminNeedsSetup ? 8 : 1}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white"
                >
                  {adminNeedsSetup ? <KeyRound className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
                  <span>{adminNeedsSetup ? 'Claim Admin Console' : 'Sign In as Admin'}</span>
                </button>
              </form>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
