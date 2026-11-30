import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  Bell,
  CreditCard,
  Download,
  Eye,
  FileText,
  LogOut,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  Shield,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import type {
  ApiLogRecord,
  ApplicationRecord,
  AuditLogRecord,
  ComplaintRecord,
  ComplaintStatus,
  PaymentOrderRecord,
  PortalSettings,
  UserRecord,
  WalletTransactionRecord,
} from '../domain/types';
import { StatusBadge } from './StatusBadge';

type AdminSection =
  | 'dashboard'
  | 'users'
  | 'applications'
  | 'pending'
  | 'success'
  | 'failed'
  | 'wallet'
  | 'payments'
  | 'refunds'
  | 'complaints'
  | 'notifications'
  | 'api-settings'
  | 'gateway-settings'
  | 'pricing'
  | 'website-settings'
  | 'api-logs'
  | 'audit-logs';

interface AdminOverviewData {
  users: Omit<UserRecord, 'passwordHash'>[];
  applications: ApplicationRecord[];
  walletTransactions: WalletTransactionRecord[];
  paymentOrders: PaymentOrderRecord[];
  complaints: ComplaintRecord[];
  auditLogs: AuditLogRecord[];
  apiLogs: ApiLogRecord[];
  settings: PortalSettings;
}

export function AdminDashboardView({
  token,
  onLogout,
}: {
  token: string;
  onLogout: () => void;
}) {
  const [section, setSection] = useState<AdminSection>('dashboard');
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Wallet / Balance Transfer form
  const [adjUserId, setAdjUserId] = useState('');
  const [adjDirection, setAdjDirection] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [adjAmount, setAdjAmount] = useState('100');
  const [adjReason, setAdjReason] = useState('Admin balance transfer');
  const [transferBusy, setTransferBusy] = useState(false);
  const [quickTransferUser, setQuickTransferUser] = useState<Omit<UserRecord, 'passwordHash'> | null>(null);

  // Notification Broadcast form
  const [notifUserId, setNotifUserId] = useState('ALL');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMsg, setNotifMsg] = useState('');

  // Settings local draft
  const [draftSettings, setDraftSettings] = useState<PortalSettings | null>(null);
  const [llApiKeyInput, setLlApiKeyInput] = useState('');
  const [upiTokenInput, setUpiTokenInput] = useState('');

  // Live CSC1.TOP provider balance state
  const [providerBalance, setProviderBalance] = useState<string | null>(null);
  const [providerBalanceError, setProviderBalanceError] = useState('');
  const [checkingBalance, setCheckingBalance] = useState(false);

  // Admin status reconciliation state
  const [syncingAllPending, setSyncingAllPending] = useState(false);
  const [syncingAppId, setSyncingAppId] = useState<number | null>(null);
  const [reconcileOrderModalApp, setReconcileOrderModalApp] = useState<ApplicationRecord | null>(null);
  const [overrideProviderIdInput, setOverrideProviderIdInput] = useState('');

  // Admin API result & screenshot modal
  const [adminResultApp, setAdminResultApp] = useState<ApplicationRecord | null>(null);
  const [adminResultLoading, setAdminResultLoading] = useState(false);
  const [adminScreenshotUrl, setAdminScreenshotUrl] = useState<string | null>(null);
  const [adminScreenshotErr, setAdminScreenshotErr] = useState('');

  const checkProviderBalance = useCallback(async () => {
    setCheckingBalance(true);
    setProviderBalanceError('');
    try {
      const res = await apiRequest<{ balance: string | number | null; raw?: Record<string, unknown> }>(
        '/api/admin/provider-balance',
        { token }
      );
      setProviderBalance(res.balance !== null && res.balance !== undefined ? String(res.balance) : 'N/A');
    } catch (err) {
      setProviderBalanceError((err as Error).message);
      setProviderBalance(null);
    } finally {
      setCheckingBalance(false);
    }
  }, [token]);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiRequest<Partial<AdminOverviewData>>('/api/admin/overview', { token });
      const normalized: AdminOverviewData = {
        users: Array.isArray(res.users) ? res.users : [],
        applications: Array.isArray(res.applications) ? res.applications : [],
        walletTransactions: Array.isArray(res.walletTransactions) ? res.walletTransactions : [],
        paymentOrders: Array.isArray(res.paymentOrders) ? res.paymentOrders : [],
        complaints: Array.isArray(res.complaints) ? res.complaints : [],
        auditLogs: Array.isArray(res.auditLogs) ? res.auditLogs : [],
        apiLogs: Array.isArray(res.apiLogs) ? res.apiLogs : [],
        settings: res.settings!,
      };
      setData(normalized);
      if (res.settings) {
        setDraftSettings(res.settings);
      }
      if (!adjUserId && normalized.users.length > 0) {
        setAdjUserId(String(normalized.users[0].id));
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }, [token, adjUserId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (draftSettings?.llApiKeyConfigured && providerBalance === null && !providerBalanceError && !checkingBalance) {
      void checkProviderBalance();
    }
  }, [draftSettings?.llApiKeyConfigured, providerBalance, providerBalanceError, checkingBalance, checkProviderBalance]);

  async function toggleUserStatus(userId: number, currentStatus: 'ACTIVE' | 'BLOCKED') {
    setError('');
    setNotice('');
    await apiRequest(`/api/admin/users/${userId}/status`, {
      method: 'POST',
      token,
      body: { status: currentStatus === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE' },
    });
    setNotice(`User #${userId} status updated.`);
    void loadOverview();
  }

  async function handleWalletAdjust(e: FormEvent) {
    e.preventDefault();
    if (transferBusy) return;
    setError('');
    setNotice('');
    setTransferBusy(true);
    try {
      const targetId = quickTransferUser ? quickTransferUser.id : Number(adjUserId);
      const amountVal = Number(adjAmount);
      const res = await apiRequest<{ newBalance: number }>('/api/admin/wallet/adjust', {
        method: 'POST',
        token,
        body: {
          userId: targetId,
          direction: adjDirection,
          amount: amountVal,
          reason: adjReason.trim() || 'Admin balance transfer',
        },
      });
      setAdjReason('Admin balance transfer');
      setQuickTransferUser(null);
      setNotice(
        `Balance ${adjDirection === 'CREDIT' ? 'transferred (+' : 'deducted (-'}₹${amountVal.toFixed(2)}) for User #${targetId}. New balance: ₹${res.newBalance.toFixed(2)}.`
      );
      void loadOverview();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setTransferBusy(false);
    }
  }

  async function handleComplaintUpdate(e: FormEvent, cid: number) {
    e.preventDefault();
    const form = e.currentTarget as HTMLFormElement;
    const fd = new FormData(form);
    await apiRequest(`/api/admin/complaints/${cid}/update`, {
      method: 'POST',
      token,
      body: {
        status: fd.get('status') as ComplaintStatus,
        reply: fd.get('reply') as string,
      },
    });
    setNotice(`Complaint #${cid} updated.`);
    void loadOverview();
  }

  async function handleSendNotification(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    await apiRequest('/api/admin/notifications/send', {
      method: 'POST',
      token,
      body: {
        userId: notifUserId === 'ALL' ? null : Number(notifUserId),
        title: notifTitle,
        message: notifMsg,
      },
    });
    setNotifTitle('');
    setNotifMsg('');
    setNotice('Notification dispatched.');
    void loadOverview();
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!draftSettings) return;
    setError('');
    setNotice('');
    await apiRequest('/api/admin/settings', {
      method: 'POST',
      token,
      body: {
        settings: draftSettings,
        llApiKey: llApiKeyInput || undefined,
        upiUserToken: upiTokenInput || undefined,
      },
    });
    setLlApiKeyInput('');
    setUpiTokenInput('');
    setNotice('Settings saved. Pricing updates apply only to future applications.');
    void loadOverview();
  }

  async function handleReconcileRefund(appId: number, status: 'PENDING_CHECK' | 'CONFIRMED_BY_PROVIDER' | 'MISMATCH') {
    await apiRequest(`/api/admin/refunds/${appId}/reconcile`, {
      method: 'POST',
      token,
      body: { providerRefundReconciled: status },
    });
    setNotice('Provider refund reconciliation updated.');
    void loadOverview();
  }

  async function handleSyncAllPending() {
    setError('');
    setNotice('');
    setSyncingAllPending(true);
    try {
      const res = await apiRequest<{ totalChecked: number; synced: number }>('/api/admin/applications/sync-pending', {
        method: 'POST',
        token,
      });
      setNotice(`Checked ${res.totalChecked} pending order(s); synchronized ${res.synced} via CSC1.TOP ll_status.php.`);
      void loadOverview();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSyncingAllPending(false);
    }
  }

  async function handleRetrySingleSync(app: ApplicationRecord, providerOrderIdOverride?: string) {
    setError('');
    setNotice('');
    setSyncingAppId(app.id);
    try {
      const res = await apiRequest<{
        result: { status: string; rawStatus: string | null; outcome: string; error?: string; refundTxnId?: string | null };
      }>(`/api/admin/applications/${app.id}/sync`, {
        method: 'POST',
        token,
        body: providerOrderIdOverride ? { providerOrderId: providerOrderIdOverride } : {},
      });
      const r = res.result;
      setNotice(
        `Order ${app.internalOrderId}: ${r.status} (Provider: ${r.rawStatus || '-'}, Outcome: ${r.outcome}${r.refundTxnId ? `, Refunded: ${r.refundTxnId}` : ''})${r.error ? ` — ${r.error}` : ''}`
      );
      setReconcileOrderModalApp(null);
      setOverrideProviderIdInput('');
      void loadOverview();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSyncingAppId(null);
    }
  }

  async function openAdminResultModal(app: ApplicationRecord) {
    if (adminScreenshotUrl) {
      URL.revokeObjectURL(adminScreenshotUrl);
      setAdminScreenshotUrl(null);
    }
    setAdminScreenshotErr('');
    setAdminResultApp(app);
    setAdminResultLoading(true);
    try {
      const res = await apiRequest<{ ok: boolean; application: ApplicationRecord; error?: string | null }>(
        `/api/admin/applications/${app.id}/result`,
        { token }
      );
      setAdminResultApp(res.application);
      void loadOverview();
      if (res.application.status === 'SUCCESS' && res.application.providerOrderId) {
        const imgRes = await fetch(`/api/admin/applications/${app.id}/screenshot`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (imgRes.ok) {
          const blob = await imgRes.blob();
          setAdminScreenshotUrl(URL.createObjectURL(blob));
        } else {
          const ej = (await imgRes.json().catch(() => null)) as { error?: string } | null;
          setAdminScreenshotErr(ej?.error || `Screenshot unavailable (HTTP ${imgRes.status}).`);
        }
      }
    } catch (err) {
      setAdminScreenshotErr((err as Error).message);
    } finally {
      setAdminResultLoading(false);
    }
  }

  if (!data || !draftSettings) {
    return (
      <div className="min-h-screen bg-[#070D1A] text-slate-300 flex items-center justify-center text-sm">
        Loading Admin Console...
      </div>
    );
  }

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const totalDeposits = data.walletTransactions
    .filter((t) => t.txnType === 'DEPOSIT')
    .reduce((acc, t) => acc + t.amount, 0);
  const totalRevenue = data.applications
    .filter((a) => a.status === 'SUCCESS')
    .reduce((acc, a) => acc + a.customerPriceSnapshot, 0);
  const totalRefunds = data.applications
    .filter((a) => a.refundStatus === 'REFUNDED')
    .reduce((acc, a) => acc + a.customerPriceSnapshot, 0);

  const navItems: { id: AdminSection; label: string; icon: typeof Activity }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: Activity },
    { id: 'users', label: 'All Users', icon: Users },
    { id: 'applications', label: 'Applications', icon: FileText },
    { id: 'pending', label: 'Pending Apps', icon: FileText },
    { id: 'success', label: 'Successful Apps', icon: FileText },
    { id: 'failed', label: 'Failed Apps', icon: FileText },
    { id: 'wallet', label: 'Transfer Balance', icon: Send },
    { id: 'payments', label: 'Payment Transactions', icon: CreditCard },
    { id: 'refunds', label: 'Refund Management', icon: RotateCcw },
    { id: 'complaints', label: 'Complaints', icon: MessageSquare },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'api-settings', label: 'API Settings', icon: Settings },
    { id: 'gateway-settings', label: 'Payment Gateway', icon: CreditCard },
    { id: 'pricing', label: 'Service Pricing', icon: Settings },
    { id: 'website-settings', label: 'Website Settings', icon: Settings },
    { id: 'api-logs', label: 'API Sync Logs', icon: FileText },
    { id: 'audit-logs', label: 'Admin Audit Logs', icon: Shield },
  ];

  const filteredApps = data.applications.filter((a) => {
    if (section === 'pending') return ['SUBMITTING', 'PENDING', 'PENDING_REVIEW'].includes(a.status);
    if (section === 'success') return a.status === 'SUCCESS';
    if (section === 'failed') return a.status === 'FAILED';
    return true;
  });

  const failedRefundApps = data.applications.filter((a) => a.status === 'FAILED');

  return (
    <div className="min-h-screen bg-[#070D1A] text-slate-100 flex">
      <aside className="w-64 border-r border-slate-800/80 bg-[#0B1222] p-3 hidden lg:flex lg:sticky lg:top-0 lg:h-screen lg:flex-col gap-1 shrink-0">
        <div className="px-3 py-3 font-display font-bold text-base text-white border-b border-slate-800/80 mb-2">
          Admin Console
        </div>
        <nav className="flex-1 overflow-y-auto space-y-0.5 text-xs">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setNotice('');
                  setError('');
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
                  section === item.id
                    ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30 font-semibold'
                    : 'text-slate-300 hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={onLogout}
          className="mt-2 flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold text-rose-400 hover:bg-rose-500/10"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Logout</span>
        </button>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-slate-800/80 bg-[#0B1222]/90 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <select
              aria-label="Admin section navigation"
              value={section}
              onChange={(e) => setSection(e.target.value as AdminSection)}
              className="lg:hidden rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
            >
              {navItems.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
            <h1 className="font-display text-base font-semibold text-white truncate">
              {navItems.find((n) => n.id === section)?.label}
            </h1>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSection('wallet');
                setAdjDirection('CREDIT');
                setNotice('');
                setError('');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Transfer Balance</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-300"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {notice && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-300">
              {notice}
            </div>
          )}
          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          {section === 'dashboard' && (
            <div className="space-y-4">
              <div className="surface-glass rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 border border-blue-500/25">
                <div>
                  <div className="text-xs text-slate-400">CSC1.TOP Provider Wallet Balance (balance.php)</div>
                  <div className="text-xl font-bold font-mono-num mt-0.5 text-white">
                    {providerBalance !== null
                      ? `₹${providerBalance}`
                      : draftSettings.llApiKeyConfigured
                        ? 'Click Check Live Balance'
                        : 'API Key Not Configured'}
                  </div>
                  {providerBalanceError && (
                    <div className="text-xs text-amber-300 mt-1">{providerBalanceError}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void checkProviderBalance()}
                  disabled={checkingBalance || !draftSettings.llApiKeyConfigured}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingBalance ? 'animate-spin' : ''}`} />
                  <span>{checkingBalance ? 'Checking...' : 'Check Live Balance'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                <div className="surface-elevated rounded-xl p-4">
                  <div className="text-xs text-slate-400">Total Customers</div>
                  <div className="text-2xl font-bold font-mono-num mt-1">{data.users.length}</div>
                </div>
                <div className="surface-elevated rounded-xl p-4">
                  <div className="text-xs text-slate-400">Active Customers</div>
                  <div className="text-2xl font-bold font-mono-num mt-1 text-emerald-400">
                    {data.users.filter((u) => u.status === 'ACTIVE').length}
                  </div>
                </div>
                <div className="surface-elevated rounded-xl p-4">
                  <div className="text-xs text-slate-400">Total Applications</div>
                  <div className="text-2xl font-bold font-mono-num mt-1">{data.applications.length}</div>
                </div>
                <div className="surface-elevated rounded-xl p-4">
                  <div className="text-xs text-slate-400">Pending Applications</div>
                  <div className="text-2xl font-bold font-mono-num mt-1 text-sky-300">
                    {data.applications.filter((a) => ['SUBMITTING', 'PENDING', 'PENDING_REVIEW'].includes(a.status)).length}
                  </div>
                </div>
                <div className="surface-elevated rounded-xl p-4">
                  <div className="text-xs text-slate-400">Today&apos;s Applications</div>
                  <div className="text-2xl font-bold font-mono-num mt-1 text-blue-400">
                    {data.applications.filter((a) => a.createdAt.startsWith(todayPrefix)).length}
                  </div>
                </div>
                <div className="surface-elevated rounded-xl p-4">
                  <div className="text-xs text-slate-400">Successful Applications</div>
                  <div className="text-2xl font-bold font-mono-num mt-1 text-emerald-400">
                    {data.applications.filter((a) => a.status === 'SUCCESS').length}
                  </div>
                </div>
                <div className="surface-elevated rounded-xl p-4">
                  <div className="text-xs text-slate-400">Failed Applications</div>
                  <div className="text-2xl font-bold font-mono-num mt-1 text-rose-400">
                    {data.applications.filter((a) => a.status === 'FAILED').length}
                  </div>
                </div>
                <div className="surface-elevated rounded-xl p-4">
                  <div className="text-xs text-slate-400">Total Wallet Deposits</div>
                  <div className="text-xl font-bold font-mono-num mt-1">₹{totalDeposits.toFixed(2)}</div>
                </div>
                <div className="surface-elevated rounded-xl p-4">
                  <div className="text-xs text-slate-400">Total Service Revenue</div>
                  <div className="text-xl font-bold font-mono-num mt-1 text-blue-300">₹{totalRevenue.toFixed(2)}</div>
                </div>
                <div className="surface-elevated rounded-xl p-4">
                  <div className="text-xs text-slate-400">Total Refunds</div>
                  <div className="text-xl font-bold font-mono-num mt-1 text-amber-300">₹{totalRefunds.toFixed(2)}</div>
                </div>
              </div>
            </div>
          )}

          {section === 'users' && (
            <div className="surface-elevated rounded-xl overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-slate-400">
                  <tr>
                    <th className="p-3.5">ID</th>
                    <th className="p-3.5">Name</th>
                    <th className="p-3.5">Mobile</th>
                    <th className="p-3.5 text-right">Wallet Balance</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.users.map((u) => (
                    <tr key={u.id}>
                      <td className="p-3.5 font-mono-num text-xs">#{u.id}</td>
                      <td className="p-3.5">{u.fullName}</td>
                      <td className="p-3.5 font-mono-num">{u.mobile}</td>
                      <td className="p-3.5 text-right font-mono-num">₹{u.walletBalance.toFixed(2)}</td>
                      <td className="p-3.5"><StatusBadge status={u.status} /></td>
                      <td className="p-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setQuickTransferUser(u);
                              setAdjUserId(String(u.id));
                              setAdjDirection('CREDIT');
                              setAdjAmount('100');
                              setAdjReason('Admin balance transfer');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                          >
                            <Send className="w-3 h-3" />
                            <span>Transfer Balance</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleUserStatus(u.id, u.status)}
                            className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white"
                          >
                            {u.status === 'ACTIVE' ? 'Block Account' : 'Unblock Account'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {['applications', 'pending', 'success', 'failed'].includes(section) && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-400">
                  Showing {filteredApps.length} application(s). Confirmed CSC1.TOP failures trigger a single automatic ₹{draftSettings.llExamPrice.toFixed(0)} customer wallet refund.
                </div>
                <button
                  type="button"
                  onClick={() => void handleSyncAllPending()}
                  disabled={syncingAllPending}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingAllPending ? 'animate-spin' : ''}`} />
                  <span>{syncingAllPending ? 'Syncing Pending...' : 'Sync All Pending Now'}</span>
                </button>
              </div>
              <div className="surface-elevated rounded-xl overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs text-slate-400">
                    <tr>
                      <th className="p-3.5">Order IDs</th>
                      <th className="p-3.5">App Number</th>
                      <th className="p-3.5">Service</th>
                      <th className="p-3.5 text-right">Price Snapshot</th>
                      <th className="p-3.5">Status &amp; Provider Reason</th>
                      <th className="p-3.5">Refund</th>
                      <th className="p-3.5">Reconcile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredApps.map((a) => (
                      <tr key={a.id}>
                        <td className="p-3.5 font-mono-num text-xs">
                          <div className="text-white">{a.internalOrderId}</div>
                          <div className="text-slate-400">{a.providerOrderId || 'Missing provider ID'}</div>
                        </td>
                        <td className="p-3.5 font-mono-num">{a.applicationNumber}</td>
                        <td className="p-3.5 text-xs">{a.serviceType}</td>
                        <td className="p-3.5 text-right font-mono-num">₹{a.customerPriceSnapshot.toFixed(2)}</td>
                        <td className="p-3.5 text-xs">
                          <StatusBadge status={a.status} />
                          {a.providerRawStatus && (
                            <div className="text-[11px] font-mono-num text-slate-400 mt-1">
                              Provider: {a.providerRawStatus}
                            </div>
                          )}
                          {a.status === 'SUCCESS' && a.resultSummary && (
                            <div className="text-[11px] text-emerald-300 mt-0.5 max-w-xs">{a.resultSummary}</div>
                          )}
                          {a.failureReason && (
                            <div className="text-[11px] text-rose-300 mt-0.5 max-w-xs">{a.failureReason}</div>
                          )}
                        </td>
                        <td className="p-3.5 text-xs font-mono-num">
                          <div>{a.refundStatus}</div>
                          {a.refundTxnId && <div className="text-emerald-400 text-[11px]">{a.refundTxnId}</div>}
                        </td>
                        <td className="p-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={syncingAppId === a.id}
                              onClick={() => {
                                if (!a.providerOrderId) {
                                  setReconcileOrderModalApp(a);
                                  setOverrideProviderIdInput('');
                                } else {
                                  void handleRetrySingleSync(a);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-medium text-white whitespace-nowrap"
                            >
                              <RefreshCw className={`w-3 h-3 ${syncingAppId === a.id ? 'animate-spin' : ''}`} />
                              <span>{a.providerOrderId ? 'Retry Sync' : 'Link ID & Sync'}</span>
                            </button>
                            {(a.providerOrderId || a.status === 'SUCCESS' || a.resultPayloadRedacted) && (
                              <button
                                type="button"
                                onClick={() => void openAdminResultModal(a)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/30 text-xs font-medium text-blue-300 whitespace-nowrap"
                              >
                                <Eye className="w-3 h-3" />
                                <span>View Result</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredApps.length === 0 && (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-xs text-slate-400">
                          No applications in this queue.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'wallet' && (
            <div className="space-y-6">
              <form onSubmit={handleWalletAdjust} className="max-w-xl surface-glass rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-base font-semibold text-white">Transfer Balance to User</h2>
                <p className="text-xs text-slate-400">
                  Credit or debit any customer wallet instantly. Every transfer updates the immutable ledger, sends an in-app notification, and writes an audit record.
                </p>
                <div>
                  <label htmlFor="adm-adj-user" className="block text-xs text-slate-300 mb-1">Select Customer</label>
                  <select
                    id="adm-adj-user"
                    value={adjUserId}
                    onChange={(e) => setAdjUserId(e.target.value)}
                    className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                  >
                    {data.users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.fullName} ({u.mobile}) — Current: ₹{u.walletBalance.toFixed(2)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="adm-adj-dir" className="block text-xs text-slate-300 mb-1">Transfer Type</label>
                    <select
                      id="adm-adj-dir"
                      value={adjDirection}
                      onChange={(e) => setAdjDirection(e.target.value as 'CREDIT' | 'DEBIT')}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                    >
                      <option value="CREDIT">Transfer / Add Balance (+)</option>
                      <option value="DEBIT">Deduct Balance (-)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="adm-adj-amt" className="block text-xs text-slate-300 mb-1">Amount (INR)</label>
                    <input
                      id="adm-adj-amt"
                      type="number"
                      min="1"
                      step="0.01"
                      required
                      value={adjAmount}
                      onChange={(e) => setAdjAmount(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white font-mono-num"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[100, 250, 500, 1000, 2000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAdjAmount(String(preset))}
                      className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-mono-num text-blue-300"
                    >
                      +₹{preset}
                    </button>
                  ))}
                </div>
                <div>
                  <label htmlFor="adm-adj-reason" className="block text-xs text-slate-300 mb-1">Transfer Note / Reason</label>
                  <input
                    id="adm-adj-reason"
                    type="text"
                    required
                    minLength={5}
                    placeholder="e.g. Admin balance transfer / UPI UTR #..."
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={transferBusy}
                  className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 py-2.5 text-sm font-semibold text-white"
                >
                  {transferBusy
                    ? 'Processing Transfer...'
                    : adjDirection === 'CREDIT'
                      ? `Transfer ₹${Number(adjAmount || 0).toFixed(2)} to User`
                      : `Deduct ₹${Number(adjAmount || 0).toFixed(2)} from User`}
                </button>
              </form>

              <div className="surface-elevated rounded-xl overflow-x-auto">
                <div className="px-4 py-3 border-b border-slate-800 text-xs font-semibold text-slate-300">
                  Recent Admin Wallet Transfers
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="p-3.5">Ref</th>
                      <th className="p-3.5">User ID</th>
                      <th className="p-3.5">Type</th>
                      <th className="p-3.5 text-right">Amount</th>
                      <th className="p-3.5 text-right">New Balance</th>
                      <th className="p-3.5">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.walletTransactions
                      .filter((t) => t.txnType === 'ADMIN_CREDIT' || t.txnType === 'ADMIN_DEBIT')
                      .slice(0, 15)
                      .map((t) => (
                        <tr key={t.id}>
                          <td className="p-3.5 font-mono-num text-white">{t.txnRef}</td>
                          <td className="p-3.5 font-mono-num">User #{t.userId}</td>
                          <td className="p-3.5">
                            <span className={t.direction === 'CREDIT' ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                              {t.txnType}
                            </span>
                          </td>
                          <td className="p-3.5 text-right font-mono-num">
                            {t.direction === 'CREDIT' ? '+' : '-'}₹{t.amount.toFixed(2)}
                          </td>
                          <td className="p-3.5 text-right font-mono-num text-slate-300">₹{t.balanceAfter.toFixed(2)}</td>
                          <td className="p-3.5 text-slate-300">{t.description}</td>
                        </tr>
                      ))}
                    {data.walletTransactions.filter((t) => t.txnType === 'ADMIN_CREDIT' || t.txnType === 'ADMIN_DEBIT').length === 0 && (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-slate-400">
                          No admin balance transfers recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'payments' && (
            <div className="surface-elevated rounded-xl overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-slate-400">
                  <tr>
                    <th className="p-3.5">Merchant Order</th>
                    <th className="p-3.5">Gateway Order</th>
                    <th className="p-3.5 text-right">Amount</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.paymentOrders.map((p) => (
                    <tr key={p.id}>
                      <td className="p-3.5 font-mono-num text-xs">{p.merchantOrderId}</td>
                      <td className="p-3.5 font-mono-num text-xs text-slate-400">{p.gatewayOrderId || '-'}</td>
                      <td className="p-3.5 text-right font-mono-num">₹{p.amount.toFixed(2)}</td>
                      <td className="p-3.5"><StatusBadge status={p.status} /></td>
                      <td className="p-3.5 font-mono-num text-xs text-slate-300">{p.gatewayReference || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {section === 'refunds' && (
            <div className="surface-elevated rounded-xl overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-slate-400">
                  <tr>
                    <th className="p-3.5">Order ID</th>
                    <th className="p-3.5">Customer Refund</th>
                    <th className="p-3.5 text-right">Amount</th>
                    <th className="p-3.5">Provider Reconciliation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {failedRefundApps.map((a) => (
                    <tr key={a.id}>
                      <td className="p-3.5 font-mono-num text-xs">{a.internalOrderId}</td>
                      <td className="p-3.5 text-xs">
                        <StatusBadge status={a.refundStatus} />
                        <div className="text-slate-500 font-mono-num mt-0.5">{a.refundTxnId || '-'}</div>
                      </td>
                      <td className="p-3.5 text-right font-mono-num">₹{a.customerPriceSnapshot.toFixed(2)}</td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Provider reconciliation for ${a.internalOrderId}`}
                            value={a.providerRefundReconciled}
                            onChange={(e) =>
                              handleReconcileRefund(
                                a.id,
                                e.target.value as 'PENDING_CHECK' | 'CONFIRMED_BY_PROVIDER' | 'MISMATCH'
                              )
                            }
                            className="rounded bg-slate-900 border border-slate-700 px-2.5 py-1 text-xs text-white"
                          >
                            <option value="PENDING_CHECK">PENDING_CHECK</option>
                            <option value="CONFIRMED_BY_PROVIDER">CONFIRMED_BY_PROVIDER</option>
                            <option value="MISMATCH">MISMATCH</option>
                          </select>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {section === 'complaints' && (
            <div className="space-y-4">
              {data.complaints.map((c) => (
                <form
                  key={c.id}
                  onSubmit={(e) => handleComplaintUpdate(e, c.id)}
                  className="surface-elevated rounded-xl p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-white text-sm">
                      {c.subject} <span className="text-xs font-mono-num text-slate-400">({c.complaintCode})</span>
                    </div>
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="text-xs text-slate-300">{c.description}</p>
                  <div className="flex flex-wrap gap-3">
                    <select
                      name="status"
                      defaultValue={c.status}
                      className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-white"
                    >
                      <option value="OPEN">OPEN</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="RESOLVED">RESOLVED</option>
                      <option value="REJECTED">REJECTED</option>
                    </select>
                    <input
                      name="reply"
                      type="text"
                      placeholder="Write admin reply..."
                      className="flex-1 min-w-[220px] rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-white"
                    />
                    <button type="submit" className="px-4 py-1.5 rounded-lg bg-blue-600 text-xs font-semibold text-white">
                      Update Complaint
                    </button>
                  </div>
                </form>
              ))}
            </div>
          )}

          {section === 'notifications' && (
            <form onSubmit={handleSendNotification} className="max-w-xl surface-glass rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-white">Send In-App Notification</h2>
              <div>
                <label htmlFor="adm-n-target" className="block text-xs text-slate-300 mb-1">Recipient</label>
                <select
                  id="adm-n-target"
                  value={notifUserId}
                  onChange={(e) => setNotifUserId(e.target.value)}
                  className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                >
                  <option value="ALL">All Active Customers</option>
                  {data.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({u.mobile})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="adm-n-title" className="block text-xs text-slate-300 mb-1">Title</label>
                <input
                  id="adm-n-title"
                  type="text"
                  required
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label htmlFor="adm-n-msg" className="block text-xs text-slate-300 mb-1">Message</label>
                <textarea
                  id="adm-n-msg"
                  rows={4}
                  required
                  value={notifMsg}
                  onChange={(e) => setNotifMsg(e.target.value)}
                  className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                />
              </div>
              <button type="submit" className="px-5 py-2.5 rounded-lg bg-blue-600 text-sm font-semibold text-white">
                Send Notification
              </button>
            </form>
          )}

          {['api-settings', 'gateway-settings', 'pricing', 'website-settings'].includes(section) && (
            <form onSubmit={handleSaveSettings} className="max-w-2xl surface-glass rounded-2xl p-6 space-y-4">
              {section === 'pricing' && (
                <>
                  <h2 className="font-display text-base font-semibold text-white">Service Pricing &amp; Availability</h2>
                  <p className="text-xs text-slate-400">
                    Price edits apply exclusively to newly submitted applications; existing orders retain their locked price snapshot.
                  </p>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="set-ll-price" className="block text-xs text-slate-300 mb-1">
                        LL Exam Apply Price (INR)
                      </label>
                      <input
                        id="set-ll-price"
                        type="number"
                        step="0.01"
                        min="1"
                        value={draftSettings.llExamPrice}
                        onChange={(e) =>
                          setDraftSettings({ ...draftSettings, llExamPrice: Number(e.target.value) })
                        }
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white font-mono-num"
                      />
                    </div>
                    <div>
                      <label htmlFor="set-pr-price" className="block text-xs text-slate-300 mb-1">
                        Password Reset Price (INR)
                      </label>
                      <input
                        id="set-pr-price"
                        type="number"
                        step="0.01"
                        min="1"
                        value={draftSettings.passwordResetPrice}
                        onChange={(e) =>
                          setDraftSettings({ ...draftSettings, passwordResetPrice: Number(e.target.value) })
                        }
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white font-mono-num"
                      />
                    </div>
                  </div>
                  <div className="space-y-2 pt-2 text-xs">
                    <label className="flex items-center gap-2 text-slate-200">
                      <input
                        type="checkbox"
                        checked={draftSettings.llExamEnabled}
                        onChange={(e) => setDraftSettings({ ...draftSettings, llExamEnabled: e.target.checked })}
                      />
                      <span>Enable LL Exam Apply Service</span>
                    </label>
                    <label className="flex items-center gap-2 text-slate-200">
                      <input
                        type="checkbox"
                        checked={draftSettings.passwordResetVerifiedWithProvider}
                        onChange={(e) =>
                          setDraftSettings({
                            ...draftSettings,
                            passwordResetVerifiedWithProvider: e.target.checked,
                          })
                        }
                      />
                      <span>Provider confirmed type=resend performs Password Reset</span>
                    </label>
                    <label className="flex items-center gap-2 text-slate-200">
                      <input
                        type="checkbox"
                        checked={draftSettings.passwordResetEnabled}
                        onChange={(e) =>
                          setDraftSettings({ ...draftSettings, passwordResetEnabled: e.target.checked })
                        }
                      />
                      <span>Enable Password Reset Service</span>
                    </label>
                  </div>
                </>
              )}

              {section === 'api-settings' && (
                <>
                  <h2 className="font-display text-base font-semibold text-white">LL API Settings (csc1.top)</h2>
                  <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-400">Provider Balance (GET /balance.php)</div>
                      <div className="text-sm font-mono-num font-bold text-white mt-0.5">
                        {providerBalance !== null
                          ? `₹${providerBalance}`
                          : draftSettings.llApiKeyConfigured
                            ? 'Ready to verify'
                            : 'Configure key & save first'}
                      </div>
                      {providerBalanceError && (
                        <div className="text-[11px] text-amber-300 mt-0.5">{providerBalanceError}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void checkProviderBalance()}
                      disabled={checkingBalance || !draftSettings.llApiKeyConfigured}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs text-white"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${checkingBalance ? 'animate-spin' : ''}`} />
                      <span>Test Balance</span>
                    </button>
                  </div>
                  <div>
                    <label htmlFor="set-ll-url" className="block text-xs text-slate-300 mb-1">LL API Base URL</label>
                    <input
                      id="set-ll-url"
                      type="url"
                      value={draftSettings.llApiBaseUrl}
                      onChange={(e) => setDraftSettings({ ...draftSettings, llApiBaseUrl: e.target.value })}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-ll-key" className="block text-xs text-slate-300 mb-1">
                      X-API-Key ({draftSettings.llApiKeyConfigured ? 'Configured on server' : 'Not configured'})
                    </label>
                    <input
                      id="set-ll-key"
                      type="password"
                      placeholder="Enter new API key (leave blank to preserve)"
                      value={llApiKeyInput}
                      onChange={(e) => setLlApiKeyInput(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                    />
                  </div>
                </>
              )}

              {section === 'gateway-settings' && (
                <>
                  <h2 className="font-display text-base font-semibold text-white">UPI Payment Gateway (UPI.eSevaPrint.us.cc)</h2>
                  <div>
                    <label htmlFor="set-gw-url" className="block text-xs text-slate-300 mb-1">Gateway Base URL</label>
                    <input
                      id="set-gw-url"
                      type="url"
                      value={draftSettings.upiGatewayBaseUrl}
                      onChange={(e) => setDraftSettings({ ...draftSettings, upiGatewayBaseUrl: e.target.value })}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-gw-tok" className="block text-xs text-slate-300 mb-1">
                      User Token ({draftSettings.upiTokenConfigured ? 'Configured on server' : 'Not configured'})
                    </label>
                    <input
                      id="set-gw-tok"
                      type="password"
                      placeholder="Enter new user_token (leave blank to preserve)"
                      value={upiTokenInput}
                      onChange={(e) => setUpiTokenInput(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                    />
                  </div>
                </>
              )}

              {section === 'website-settings' && (
                <>
                  <h2 className="font-display text-base font-semibold text-white">Website &amp; External Links</h2>
                  <div>
                    <label htmlFor="set-site" className="block text-xs text-slate-300 mb-1">Portal Name</label>
                    <input
                      id="set-site"
                      type="text"
                      value={draftSettings.siteName}
                      onChange={(e) => setDraftSettings({ ...draftSettings, siteName: e.target.value })}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-wa-sup" className="block text-xs text-slate-300 mb-1">WhatsApp Support URL</label>
                    <input
                      id="set-wa-sup"
                      type="url"
                      value={draftSettings.whatsappSupportUrl}
                      onChange={(e) => setDraftSettings({ ...draftSettings, whatsappSupportUrl: e.target.value })}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-wa-num" className="block text-xs text-slate-300 mb-1">Support Number</label>
                    <input
                      id="set-wa-num"
                      type="text"
                      value={draftSettings.whatsappSupportNumber}
                      onChange={(e) => setDraftSettings({ ...draftSettings, whatsappSupportNumber: e.target.value })}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-wa-grp" className="block text-xs text-slate-300 mb-1">WhatsApp Group URL</label>
                    <input
                      id="set-wa-grp"
                      type="url"
                      value={draftSettings.whatsappGroupUrl}
                      onChange={(e) => setDraftSettings({ ...draftSettings, whatsappGroupUrl: e.target.value })}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="set-print" className="block text-xs text-slate-300 mb-1">Print Portal URL</label>
                    <input
                      id="set-print"
                      type="url"
                      value={draftSettings.printPortalUrl}
                      onChange={(e) => setDraftSettings({ ...draftSettings, printPortalUrl: e.target.value })}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                    />
                  </div>
                </>
              )}

              <button type="submit" className="px-6 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white">
                Save Settings
              </button>
            </form>
          )}

          {section === 'api-logs' && (
            <div className="surface-elevated rounded-xl overflow-x-auto">
              <div className="px-4 py-3 border-b border-slate-800 text-xs text-slate-400">
                Redacted CSC1.TOP API calls &amp; raw JSON status responses (API keys, passwords, and sensitive applicant fields stripped).
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="p-3.5">Time</th>
                    <th className="p-3.5">Order Ref</th>
                    <th className="p-3.5">Provider Order ID</th>
                    <th className="p-3.5">HTTP / Outcome</th>
                    <th className="p-3.5">Redacted Raw Response</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.apiLogs.map((log) => (
                    <tr key={log.id} className="align-top">
                      <td className="p-3.5 font-mono-num text-slate-400 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="p-3.5 font-mono-num text-white whitespace-nowrap">{log.referenceId || '-'}</td>
                      <td className="p-3.5 font-mono-num text-blue-300 whitespace-nowrap">{log.providerOrderId || '-'}</td>
                      <td className="p-3.5 whitespace-nowrap">
                        <div className="font-mono-num text-slate-200">
                          {log.method} · HTTP {log.httpStatus ?? '-'}
                        </div>
                        <div className="text-[11px] font-semibold text-amber-300">{log.outcome}</div>
                        {log.errorMessage && <div className="text-[11px] text-rose-300 mt-0.5">{log.errorMessage}</div>}
                      </td>
                      <td className="p-3.5 font-mono-num text-[11px] text-slate-300 max-w-md break-all">
                        {log.responseRedacted || '(empty body)'}
                      </td>
                    </tr>
                  ))}
                  {data.apiLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-400">
                        No API status synchronization logs recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {section === 'audit-logs' && (
            <div className="surface-elevated rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="p-3.5">Timestamp</th>
                    <th className="p-3.5">Actor</th>
                    <th className="p-3.5">Action</th>
                    <th className="p-3.5">Target</th>
                    <th className="p-3.5">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="p-3.5 font-mono-num text-slate-400">{new Date(l.createdAt).toLocaleString()}</td>
                      <td className="p-3.5">{l.actorType} {l.actorId ? `#${l.actorId}` : ''}</td>
                      <td className="p-3.5 font-mono-num text-blue-300">{l.action}</td>
                      <td className="p-3.5 font-mono-num">{l.targetType} {l.targetId}</td>
                      <td className="p-3.5 text-slate-300">{l.reason || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </main>
      </div>

      {quickTransferUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Transfer Balance to User"
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form onSubmit={handleWalletAdjust} className="surface-glass rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-white">Transfer Balance to User</h3>
                <p className="text-xs text-slate-400">
                  {quickTransferUser.fullName} ({quickTransferUser.mobile}) · Current: ₹{quickTransferUser.walletBalance.toFixed(2)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close transfer modal"
                onClick={() => setQuickTransferUser(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="modal-tx-dir" className="block text-xs text-slate-300 mb-1">Operation</label>
                <select
                  id="modal-tx-dir"
                  value={adjDirection}
                  onChange={(e) => setAdjDirection(e.target.value as 'CREDIT' | 'DEBIT')}
                  className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
                >
                  <option value="CREDIT">Credit (+)</option>
                  <option value="DEBIT">Debit (-)</option>
                </select>
              </div>
              <div>
                <label htmlFor="modal-tx-amt" className="block text-xs text-slate-300 mb-1">Amount (INR)</label>
                <input
                  id="modal-tx-amt"
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(e.target.value)}
                  className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white font-mono-num"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {[100, 250, 500, 1000, 2000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAdjAmount(String(preset))}
                  className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-mono-num text-blue-300"
                >
                  +₹{preset}
                </button>
              ))}
            </div>

            <div>
              <label htmlFor="modal-tx-note" className="block text-xs text-slate-300 mb-1">Transfer Note</label>
              <input
                id="modal-tx-note"
                type="text"
                required
                minLength={5}
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setQuickTransferUser(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={transferBusy}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white"
              >
                {transferBusy
                  ? 'Transferring...'
                  : adjDirection === 'CREDIT'
                    ? `Transfer ₹${Number(adjAmount || 0).toFixed(2)}`
                    : `Deduct ₹${Number(adjAmount || 0).toFixed(2)}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {reconcileOrderModalApp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Link Provider Order ID and Sync"
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRetrySingleSync(reconcileOrderModalApp, overrideProviderIdInput);
            }}
            className="surface-glass rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-white">Attach Provider Order ID &amp; Sync</h3>
                <p className="text-xs text-slate-400">
                  Order {reconcileOrderModalApp.internalOrderId} ({reconcileOrderModalApp.applicationNumber})
                </p>
              </div>
              <button
                type="button"
                aria-label="Close reconcile modal"
                onClick={() => setReconcileOrderModalApp(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label htmlFor="adm-provider-order-id" className="block text-xs text-slate-300 mb-1">
                CSC1.TOP Order ID
              </label>
              <input
                id="adm-provider-order-id"
                type="text"
                required
                placeholder="Exact order_id from CSC1.TOP panel"
                value={overrideProviderIdInput}
                onChange={(e) => setOverrideProviderIdInput(e.target.value)}
                className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white font-mono-num"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setReconcileOrderModalApp(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={syncingAppId === reconcileOrderModalApp.id}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white"
              >
                Sync Status Now
              </button>
            </div>
          </form>
        </div>
      )}

      {adminResultApp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Admin API Result Inspection"
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="surface-glass rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  API Result · {adminResultApp.applicationNumber}
                </h3>
                <p className="text-xs font-mono-num text-slate-400">
                  {adminResultApp.internalOrderId} · Provider ID: {adminResultApp.providerOrderId || 'N/A'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close admin result modal"
                onClick={() => {
                  if (adminScreenshotUrl) URL.revokeObjectURL(adminScreenshotUrl);
                  setAdminScreenshotUrl(null);
                  setAdminResultApp(null);
                }}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {adminResultLoading && (
              <div className="text-xs text-blue-300">Fetching live status &amp; result from CSC1.TOP API...</div>
            )}

            {adminResultApp.resultSummary && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-200">
                <span className="font-semibold">Summary:</span> {adminResultApp.resultSummary}
              </div>
            )}

            {adminResultApp.resultFields && Object.keys(adminResultApp.resultFields).length > 0 && (
              <div className="rounded-xl border border-slate-800 divide-y divide-slate-800/80 bg-slate-900/60">
                {Object.entries(adminResultApp.resultFields).map(([k, v]) => (
                  <div key={k} className="px-3.5 py-2 flex items-start justify-between gap-4 text-xs">
                    <span className="font-mono-num text-slate-400 shrink-0">{k}</span>
                    <span className="font-mono-num text-slate-100 text-right break-all">{v}</span>
                  </div>
                ))}
              </div>
            )}

            {adminScreenshotUrl && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">Provider Screenshot</span>
                  <a
                    href={adminScreenshotUrl}
                    download={`ll-screenshot-${adminResultApp.applicationNumber}.png`}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 text-xs font-semibold text-white"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PNG</span>
                  </a>
                </div>
                <img src={adminScreenshotUrl} alt="Provider result screenshot" className="w-full rounded-xl border border-slate-700" />
              </div>
            )}

            {adminScreenshotErr && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-200">
                {adminScreenshotErr}
              </div>
            )}

            {adminResultApp.resultPayloadRedacted && (
              <pre className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-[11px] font-mono-num text-slate-400 whitespace-pre-wrap break-all">
                {adminResultApp.resultPayloadRedacted}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
