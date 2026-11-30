import { useState, type FormEvent } from 'react';
import { CreditCard, ExternalLink, RefreshCw } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { PaymentOrderRecord, WalletTransactionRecord } from '../domain/types';
import { StatusBadge } from './StatusBadge';

interface WalletViewProps {
  mode: 'wallet' | 'transactions';
  token: string;
  walletBalance: number;
  paymentOrders: PaymentOrderRecord[];
  transactions: WalletTransactionRecord[];
  onRefresh: () => void;
}

export function WalletTransactionsView({
  mode,
  token,
  walletBalance,
  paymentOrders,
  transactions,
  onRefresh,
}: WalletViewProps) {
  const [amount, setAmount] = useState('100');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'all' | 'credit' | 'debit' | 'refund'>('all');

  async function handleCreateOrder(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await apiRequest<{ order: PaymentOrderRecord }>('/api/customer/wallet/create-order', {
        method: 'POST',
        token,
        body: { amount: Number(amount) },
      });
      if (res.order.paymentUrl) {
        setNotice(`Gateway order ${res.order.merchantOrderId} created. Open the payment URL to complete UPI payment.`);
      }
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
      onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOrder(merchantOrderId: string) {
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ order: PaymentOrderRecord }>('/api/customer/wallet/check-order', {
        method: 'POST',
        token,
        body: { merchantOrderId },
      });
      setNotice(`Order ${res.order.merchantOrderId} verified: ${res.order.status}`);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const filteredTxns = transactions.filter((t) => {
    if (filter === 'credit') return t.direction === 'CREDIT';
    if (filter === 'debit') return t.direction === 'DEBIT';
    if (filter === 'refund') return t.txnType === 'AUTO_REFUND';
    return true;
  });

  if (mode === 'transactions') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#0F172A] rounded-lg border border-slate-800">
            {(['all', 'credit', 'debit', 'refund'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-4 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                  filter === f ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {f === 'all' ? 'All Ledger' : f === 'credit' ? 'Credits' : f === 'debit' ? 'Debits' : 'Refunds'}
              </button>
            ))}
          </div>
          <div className="text-xs text-slate-400 font-mono-num">
            Balance: <span className="text-white font-semibold">₹{walletBalance.toFixed(2)}</span>
          </div>
        </div>

        <div className="surface-elevated rounded-xl overflow-x-auto">
          {filteredTxns.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">No ledger entries match this filter.</div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs text-slate-400">
                <tr>
                  <th className="p-3.5">Reference</th>
                  <th className="p-3.5">Type</th>
                  <th className="p-3.5">Description</th>
                  <th className="p-3.5 text-right">Amount</th>
                  <th className="p-3.5 text-right">Balance After</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredTxns.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-800/30">
                    <td className="p-3.5 font-mono-num text-xs text-slate-200 whitespace-nowrap">{t.txnRef}</td>
                    <td className="p-3.5 text-xs text-slate-300 whitespace-nowrap">{t.txnType}</td>
                    <td className="p-3.5 text-slate-200">{t.description}</td>
                    <td
                      className={`p-3.5 text-right font-mono-num font-semibold whitespace-nowrap ${
                        t.direction === 'CREDIT' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {t.direction === 'CREDIT' ? '+' : '-'}₹{t.amount.toFixed(2)}
                    </td>
                    <td className="p-3.5 text-right font-mono-num text-slate-300 whitespace-nowrap">
                      ₹{t.balanceAfter.toFixed(2)}
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <StatusBadge status={t.status === 'COMPLETED' ? 'COMPLETED' : 'PENDING'} />
                    </td>
                    <td className="p-3.5 text-xs text-slate-400 font-mono-num whitespace-nowrap">
                      {new Date(t.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 wallet-card-3d rounded-2xl p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs text-blue-200">Immutable Wallet Ledger</span>
            <CreditCard className="w-5 h-5 text-blue-200" />
          </div>
          <div className="my-6">
            <div className="text-xs text-blue-200/80">Current Balance</div>
            <div className="text-3xl font-bold font-mono-num text-white mt-1">₹{walletBalance.toFixed(2)}</div>
          </div>
          <p className="text-xs text-blue-100/80">
            Credits are issued only after server-to-server verification from UPI.eSevaPrint.us.cc.
          </p>
        </div>

        <form onSubmit={handleCreateOrder} className="lg:col-span-7 surface-glass rounded-2xl p-6 space-y-4">
          <div>
            <h3 className="font-display text-base font-semibold text-white">Add Money via UPI Gateway</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Creates a server-signed order via UPI.eSevaPrint.us.cc (application/x-www-form-urlencoded)
            </p>
          </div>
          {error && (
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-300">
              {notice}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {[100, 250, 500, 1000].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmount(String(preset))}
                className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono-num text-slate-200"
              >
                + ₹{preset}
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="deposit-amt" className="block text-xs font-medium text-slate-300 mb-1.5">
              Deposit Amount (INR)
            </label>
            <input
              id="deposit-amt"
              type="number"
              min={10}
              max={50000}
              step="1"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2.5 text-sm text-white font-mono-num"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white transition-colors"
          >
            {busy ? 'Creating Gateway Order...' : 'Initiate UPI Deposit'}
          </button>
        </form>
      </div>

      <section className="surface-elevated rounded-xl overflow-x-auto">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-white">UPI Payment Orders</h3>
        </div>
        {paymentOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">No payment orders created yet.</div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs text-slate-400">
              <tr>
                <th className="p-3.5">Merchant Order ID</th>
                <th className="p-3.5">Gateway Order ID</th>
                <th className="p-3.5 text-right">Amount</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {paymentOrders.map((p) => (
                <tr key={p.id}>
                  <td className="p-3.5 font-mono-num text-xs text-white">{p.merchantOrderId}</td>
                  <td className="p-3.5 font-mono-num text-xs text-slate-400">{p.gatewayOrderId || '-'}</td>
                  <td className="p-3.5 text-right font-mono-num">₹{p.amount.toFixed(2)}</td>
                  <td className="p-3.5">
                    <StatusBadge status={p.status} />
                  </td>
                  <td className="p-3.5 text-xs">
                    <div className="flex items-center gap-2">
                      {p.paymentUrl && p.status === 'PENDING' && (
                        <a
                          href={p.paymentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 text-white"
                        >
                          <span>Pay Now</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {!p.walletCredited && (
                        <button
                          type="button"
                          onClick={() => handleVerifyOrder(p.merchantOrderId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Verify Server-to-Server</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
