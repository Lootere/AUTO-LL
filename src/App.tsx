import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Bell,
  Code2,
  ExternalLink,
  FileCheck2,
  HelpCircle,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MessageSquareWarning,
  Printer,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { apiRequest } from './api/client';
import { AdminDashboardView } from './components/AdminDashboardView';
import { ApplicationsView } from './components/ApplicationsView';
import { AuthViews } from './components/AuthViews';
import {
  ComplaintsView,
  NotificationsView,
  ProfileAndSupportView,
} from './components/ComplaintsNotificationsProfile';
import { CustomerDashboardView } from './components/CustomerDashboardView';
import { PhpPackageView } from './components/PhpPackageView';
import { ServicesView } from './components/ServicesView';
import { WalletTransactionsView } from './components/WalletTransactionsView';
import type {
  ApplicationRecord,
  ComplaintRecord,
  NotificationRecord,
  PaymentOrderRecord,
  PortalSettings,
  UserRecord,
  WalletTransactionRecord,
} from './domain/types';

interface CustomerDashboardPayload {
  user: Omit<UserRecord, 'passwordHash'>;
  settings: PortalSettings;
  applications: ApplicationRecord[];
  transactions: WalletTransactionRecord[];
  notifications: NotificationRecord[];
  paymentOrders: PaymentOrderRecord[];
  complaints: ComplaintRecord[];
}

const DEFAULT_SETTINGS: PortalSettings = {
  siteName: 'LL Exam Portal',
  llExamPrice: 100,
  llExamProviderRate: 80,
  llExamEnabled: true,
  passwordResetPrice: 10,
  passwordResetProviderRate: 5,
  passwordResetEnabled: true,
  passwordResetVerifiedWithProvider: true,
  whatsappSupportUrl: 'https://wa.me/9454956489',
  whatsappSupportNumber: '9454956489',
  whatsappGroupUrl: 'https://chat.whatsapp.com/DnxukM62o1l3hGD4sCSvxL',
  printPortalUrl: 'https://shivaprint.xyz',
  maxPhotoSizeKb: 512,
  sensitiveRetentionHours: 24,
  llApiBaseUrl: 'https://csc1.top/api',
  upiGatewayBaseUrl: 'https://upi.esevaprint.us.cc/api',
  llApiKeyConfigured: false,
  upiTokenConfigured: false,
};

export default function App() {
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [showPublicPackage, setShowPublicPackage] = useState(false);

  const [publicSettings, setPublicSettings] = useState<PortalSettings>(DEFAULT_SETTINGS);
  const [dashboardData, setDashboardData] = useState<CustomerDashboardPayload | null>(null);
  const [activeTab, setActiveTab] = useState<string>('dashboard');

  useEffect(() => {
    apiRequest<{ settings?: Partial<PortalSettings> }>('/api/public/config')
      .then((res) => {
        if (res?.settings) {
          setPublicSettings((prev) => ({ ...prev, ...res.settings }));
        }
      })
      .catch(() => {});
  }, []);

  const loadCustomerDashboard = useCallback(async () => {
    if (!customerToken) return;
    try {
      const data = await apiRequest<Partial<CustomerDashboardPayload>>('/api/customer/dashboard', {
        token: customerToken,
      });
      if (!data || !data.user) {
        throw new Error('Invalid customer session payload.');
      }
      const normalized: CustomerDashboardPayload = {
        user: data.user,
        settings: { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) },
        applications: Array.isArray(data.applications) ? data.applications : [],
        transactions: Array.isArray(data.transactions) ? data.transactions : [],
        notifications: Array.isArray(data.notifications) ? data.notifications : [],
        paymentOrders: Array.isArray(data.paymentOrders) ? data.paymentOrders : [],
        complaints: Array.isArray(data.complaints) ? data.complaints : [],
      };
      setDashboardData(normalized);
      setPublicSettings(normalized.settings);
    } catch {
      setCustomerToken(null);
      setDashboardData(null);
    }
  }, [customerToken]);

  useEffect(() => {
    void loadCustomerDashboard();
  }, [loadCustomerDashboard]);

  if (adminToken) {
    return (
      <AdminDashboardView
        token={adminToken}
        onLogout={() => {
          setAdminToken(null);
        }}
      />
    );
  }

  if (showPublicPackage && !customerToken) {
    return (
      <div className="min-h-screen bg-[#070D1A] text-slate-100 p-6 max-w-7xl mx-auto">
        <PhpPackageView onBack={() => setShowPublicPackage(false)} />
      </div>
    );
  }

  if (!customerToken || !dashboardData) {
    return (
      <AuthViews
        settings={publicSettings}
        onCustomerAuth={(tok) => {
          setCustomerToken(tok);
          setActiveTab('dashboard');
        }}
        onAdminAuth={(tok) => setAdminToken(tok)}
        onOpenPackageExplorer={() => setShowPublicPackage(true)}
      />
    );
  }

  const unreadCount = (dashboardData.notifications ?? []).filter((n) => !n.isRead).length;
  const s = dashboardData.settings ?? publicSettings;

  const navLinks = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'll-exam', label: 'LL Exam Apply', icon: FileCheck2 },
    { id: 'password-reset', label: 'Password Reset', icon: KeyRound },
    { id: 'applications', label: 'My Applications', icon: ListChecks },
    { id: 'wallet', label: 'Wallet', icon: Wallet },
    { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
    { id: 'complaints', label: 'Complaints', icon: MessageSquareWarning },
    { id: 'notifications', label: 'Notifications', icon: Bell, count: unreadCount },
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'php-package', label: 'cPanel PHP Source', icon: Code2 },
  ];

  const tabTitles: Record<string, string> = {
    dashboard: 'Dashboard',
    'll-exam': 'LL Exam Apply',
    'password-reset': 'Password Reset',
    applications: 'My Applications',
    wallet: 'Wallet',
    transactions: 'Transactions',
    complaints: 'Complaints',
    notifications: 'Notifications',
    profile: 'Profile & Support',
    'php-package': 'cPanel PHP & MySQL Source',
  };

  return (
    <div className="min-h-screen bg-[#070D1A] text-slate-100 flex">
      <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:flex-col border-r border-slate-800/80 bg-[#0B1222] p-3.5 shrink-0">
        <div className="px-3 py-2.5 font-display text-lg font-bold tracking-tight text-white border-b border-slate-800/80 mb-2">
          {s.siteName}
        </div>
        <nav className="flex-1 space-y-0.5 text-sm overflow-y-auto">
          {navLinks.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                  activeTab === item.id
                    ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30 font-semibold'
                    : 'text-slate-300 hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count ? (
                  <span className="text-xs font-mono-num text-blue-300">{item.count}</span>
                ) : null}
              </button>
            );
          })}

          <div className="my-2 border-t border-slate-800/80" />

          <a
            href={s.whatsappSupportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-slate-300 hover:bg-slate-800/70"
          >
            <span className="flex items-center gap-2.5">
              <HelpCircle className="w-4 h-4 shrink-0" />
              <span>Help &amp; Support</span>
            </span>
            <ExternalLink className="w-3 h-3 text-slate-500" />
          </a>
          <a
            href={s.whatsappGroupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-slate-300 hover:bg-slate-800/70"
          >
            <span className="flex items-center gap-2.5">
              <Users className="w-4 h-4 shrink-0" />
              <span>Join WhatsApp Group</span>
            </span>
            <ExternalLink className="w-3 h-3 text-slate-500" />
          </a>
          <a
            href={s.printPortalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-slate-300 hover:bg-slate-800/70"
          >
            <span className="flex items-center gap-2.5">
              <Printer className="w-4 h-4 shrink-0" />
              <span>Print Portal</span>
            </span>
            <ExternalLink className="w-3 h-3 text-slate-500" />
          </a>
        </nav>

        <button
          type="button"
          onClick={() => {
            setCustomerToken(null);
            setDashboardData(null);
          }}
          className="mt-2 flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-rose-400 hover:bg-rose-500/10"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout</span>
        </button>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-slate-800/80 bg-[#0B1222]/90 backdrop-blur px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="font-display text-base font-semibold text-white truncate">
              {tabTitles[activeTab] || 'Dashboard'}
            </h1>
          </div>
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('wallet')}
              className="text-xs sm:text-sm font-mono-num text-blue-300 hover:text-blue-200 whitespace-nowrap"
            >
              Wallet: ₹{dashboardData.user.walletBalance.toFixed(2)}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ll-exam')}
              className="hidden sm:inline-flex px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              Apply LL Exam
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomerToken(null);
                setDashboardData(null);
                setActiveTab('dashboard');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-300 whitespace-nowrap shrink-0 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <CustomerDashboardView
              user={dashboardData.user}
              settings={s}
              applications={dashboardData.applications}
              transactions={dashboardData.transactions}
              notifications={dashboardData.notifications}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'll-exam' && (
            <ServicesView
              mode="ll-exam"
              token={customerToken}
              walletBalance={dashboardData.user.walletBalance}
              settings={s}
              onSubmitted={() => {
                void loadCustomerDashboard();
                setActiveTab('applications');
              }}
            />
          )}
          {activeTab === 'password-reset' && (
            <ServicesView
              mode="password-reset"
              token={customerToken}
              walletBalance={dashboardData.user.walletBalance}
              settings={s}
              onSubmitted={() => {
                void loadCustomerDashboard();
                setActiveTab('applications');
              }}
            />
          )}
          {activeTab === 'applications' && (
            <ApplicationsView
              token={customerToken}
              applications={dashboardData.applications}
              onRefresh={() => void loadCustomerDashboard()}
            />
          )}
          {(activeTab === 'wallet' || activeTab === 'transactions') && (
            <WalletTransactionsView
              mode={activeTab}
              token={customerToken}
              walletBalance={dashboardData.user.walletBalance}
              paymentOrders={dashboardData.paymentOrders}
              transactions={dashboardData.transactions}
              onRefresh={() => void loadCustomerDashboard()}
            />
          )}
          {activeTab === 'complaints' && (
            <ComplaintsView
              token={customerToken}
              applications={dashboardData.applications}
              complaints={dashboardData.complaints}
              onRefresh={() => void loadCustomerDashboard()}
            />
          )}
          {activeTab === 'notifications' && (
            <NotificationsView
              token={customerToken}
              notifications={dashboardData.notifications}
              onRefresh={() => void loadCustomerDashboard()}
            />
          )}
          {activeTab === 'profile' && (
            <ProfileAndSupportView
              token={customerToken}
              user={dashboardData.user}
              settings={s}
              onRefresh={() => void loadCustomerDashboard()}
            />
          )}
          {activeTab === 'php-package' && <PhpPackageView />}
        </main>
      </div>

      {/* Mobile Bottom Navigation (compact <= 15% viewport height) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0B1222]/95 backdrop-blur border-t border-slate-800 flex justify-around py-1.5 px-1"
      >
        {[
          { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
          { id: 'll-exam', label: 'LL Exam', icon: FileCheck2 },
          { id: 'applications', label: 'Orders', icon: ListChecks },
          { id: 'wallet', label: 'Wallet', icon: Wallet },
          { id: 'profile', label: 'More', icon: User },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center min-w-[56px] py-1 text-[11px] font-medium ${
                active ? 'text-blue-400' : 'text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
