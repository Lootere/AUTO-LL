import { ArrowUpRight, CreditCard, FileCheck2, KeyRound, PlusCircle, ShieldCheck } from 'lucide-react';
import type {
  ApplicationRecord,
  NotificationRecord,
  PortalSettings,
  UserRecord,
  WalletTransactionRecord,
} from '../domain/types';

interface Props {
  user: Omit<UserRecord, 'passwordHash'>;
  settings: PortalSettings;
  applications: ApplicationRecord[];
  transactions: WalletTransactionRecord[];
  notifications: NotificationRecord[];
  onNavigate: (tab: string) => void;
}

export function CustomerDashboardView({
  user,
  settings,
  applications,
  transactions,
  notifications,
  onNavigate,
}: Props) {
  const totalCount = applications.length;
  const pendingCount = applications.filter((a) =>
    ['SUBMITTING', 'PENDING', 'PENDING_REVIEW'].includes(a.status)
  ).length;
  const successCount = applications.filter((a) => a.status === 'SUCCESS').length;
  const failedCount = applications.filter((a) => a.status === 'FAILED').length;

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 wallet-card-3d rounded-2xl p-6 sm:p-7 flex flex-col justify-between min-h-[210px] relative overflow-hidden">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-blue-200/90">Welcome back</p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
                {user.fullName}
              </h2>
              <p className="text-xs text-blue-100/75 font-mono-num mt-1">
                Mobile: {user.mobile}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-blue-100">
              <CreditCard className="w-5 h-5" />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs text-blue-200/80">Available Wallet Balance</div>
              <div
                data-testid="wallet-balance"
                className="text-3xl sm:text-4xl font-bold font-mono-num text-white mt-1"
              >
                ₹{user.walletBalance.toFixed(2)}
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('wallet')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-slate-950 hover:bg-blue-50 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Add Money</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ll-exam')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-500/30 hover:bg-blue-500/45 border border-blue-300/30 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <span>Apply LL Exam</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 grid grid-cols-2 gap-4">
          <div className="surface-elevated rounded-xl p-4 flex flex-col justify-between">
            <div className="text-xs text-slate-400">Total Applications</div>
            <div className="text-2xl font-bold font-mono-num text-white mt-2">{totalCount}</div>
            <button
              type="button"
              onClick={() => onNavigate('applications')}
              className="mt-3 text-left text-xs text-blue-400 hover:underline"
            >
              View all orders
            </button>
          </div>
          <div className="surface-elevated rounded-xl p-4 flex flex-col justify-between">
            <div className="text-xs text-slate-400">Pending Orders</div>
            <div className="text-2xl font-bold font-mono-num text-sky-300 mt-2">{pendingCount}</div>
            <div className="mt-3 text-xs text-slate-500">Auto-sync active</div>
          </div>
          <div className="surface-elevated rounded-xl p-4 flex flex-col justify-between">
            <div className="text-xs text-slate-400">Successful</div>
            <div className="text-2xl font-bold font-mono-num text-emerald-400 mt-2">{successCount}</div>
            <div className="mt-3 text-xs text-slate-500">Screenshots ready</div>
          </div>
          <div className="surface-elevated rounded-xl p-4 flex flex-col justify-between">
            <div className="text-xs text-slate-400">Failed &amp; Refunded</div>
            <div className="text-2xl font-bold font-mono-num text-rose-400 mt-2">{failedCount}</div>
            <div className="mt-3 text-xs text-slate-500">Protected by auto-refund</div>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="surface-glass rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <FileCheck2 className="w-4 h-4 text-blue-400" />
              <span>LL Exam Apply</span>
            </div>
            <p className="text-xs text-slate-400">
              Encrypted photo, DOB, and portal authorization · Fee ₹{settings.llExamPrice.toFixed(2)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('ll-exam')}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            Start Application
          </button>
        </div>

        <div className="surface-glass rounded-xl p-5 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <KeyRound className="w-4 h-4 text-blue-400" />
              <span>Password Reset</span>
            </div>
            <p className="text-xs text-slate-400">
              Application password reset service · Fee ₹{settings.passwordResetPrice.toFixed(2)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('password-reset')}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            Open Service
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <section className="surface-elevated rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">Recent Transactions</h3>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs text-blue-400 hover:underline"
            >
              Full Ledger
            </button>
          </div>
          {transactions.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No wallet transactions recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {transactions.slice(0, 5).map((t) => (
                <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm text-slate-200 truncate">{t.description}</div>
                    <div className="text-xs text-slate-500 font-mono-num">
                      {t.txnRef} · {new Date(t.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <div
                    className={`text-sm font-semibold font-mono-num shrink-0 ${
                      t.direction === 'CREDIT' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {t.direction === 'CREDIT' ? '+' : '-'}₹{t.amount.toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="surface-elevated rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">Recent Notifications</h3>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs text-blue-400 hover:underline"
            >
              View All
            </button>
          </div>
          {notifications.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No notifications yet.</div>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {notifications.slice(0, 5).map((n) => (
                <div key={n.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-100">{n.title}</span>
                    <span className={`text-xs font-medium ${n.isRead ? 'text-slate-500' : 'text-blue-400'}`}>
                      {n.isRead ? 'Read' : 'Unread'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">{n.message}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="surface-elevated rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <span className="inline-flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
          <span>
            Sensitive applicant DOB, passwords, and photos are encrypted and automatically purged after completion or {settings.sensitiveRetentionHours}h retention.
          </span>
        </span>
      </div>
    </div>
  );
}
