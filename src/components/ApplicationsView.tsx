import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Eye, FileText, RefreshCw, X } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { ApplicationRecord } from '../domain/types';
import { StatusBadge } from './StatusBadge';

interface ApplicationsViewProps {
  token: string;
  applications: ApplicationRecord[];
  onRefresh: () => void;
}

interface LiveResultResponse {
  ok: boolean;
  application: ApplicationRecord;
  liveFetched: boolean;
  outcome: string;
  error: string | null;
}

export function ApplicationsView({ token, applications, onRefresh }: ApplicationsViewProps) {
  const [tab, setTab] = useState<'pending' | 'success' | 'failed'>('pending');
  const [syncing, setSyncing] = useState(false);
  const [screenshotError, setScreenshotError] = useState('');
  const [syncNote, setSyncNote] = useState('');

  // Unified API Result & Screenshot Modal
  const [resultModalApp, setResultModalApp] = useState<ApplicationRecord | null>(null);
  const [resultLoading, setResultLoading] = useState(false);
  const [resultFetchMeta, setResultFetchMeta] = useState<{
    liveFetched: boolean;
    outcome: string;
    error: string | null;
  } | null>(null);
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [screenshotLoading, setScreenshotLoading] = useState(false);
  const [modalScreenshotErr, setModalScreenshotErr] = useState('');

  const pendingApps = applications.filter((a) =>
    ['SUBMITTING', 'PENDING', 'PENDING_REVIEW'].includes(a.status)
  );
  const successApps = applications.filter((a) => a.status === 'SUCCESS');
  const failedApps = applications.filter((a) => a.status === 'FAILED');

  const visibleApps =
    tab === 'pending' ? pendingApps : tab === 'success' ? successApps : failedApps;

  function clearScreenshotObjectUrl() {
    if (screenshotUrl) {
      URL.revokeObjectURL(screenshotUrl);
      setScreenshotUrl(null);
    }
  }

  function closeResultModal() {
    clearScreenshotObjectUrl();
    setResultModalApp(null);
    setResultFetchMeta(null);
    setModalScreenshotErr('');
  }

  async function syncNow() {
    setSyncing(true);
    try {
      const res = await apiRequest<{
        synced: number;
        updated?: Array<{ id: number; status: string; rawStatus: string | null; outcome: string }>;
      }>('/api/customer/applications/sync', { method: 'POST', token });
      if (res.synced > 0) {
        const failedCount = (res.updated || []).filter((u) => u.status === 'FAILED').length;
        const successCount = (res.updated || []).filter((u) => u.status === 'SUCCESS').length;
        if (failedCount > 0) {
          setSyncNote(`${failedCount} order(s) rejected by provider and automatically refunded to your wallet.`);
        } else if (successCount > 0) {
          setSyncNote(`${successCount} order(s) completed — result fetched from API and ready in Success tab.`);
          if (pendingApps.length <= successCount) {
            setTab('success');
          }
        }
        onRefresh();
      }
    } catch {
      // ignore transient poll failures; keep application status unchanged
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (pendingApps.length === 0) return;
    void syncNow();
    const id = window.setInterval(() => {
      if (!document.hidden) {
        void syncNow();
      }
    }, 12000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingApps.length]);

  async function loadScreenshotIntoModal(app: ApplicationRecord) {
    if (app.status !== 'SUCCESS' || !app.providerOrderId) return;
    setScreenshotLoading(true);
    setModalScreenshotErr('');
    try {
      const res = await fetch(`/api/customer/applications/${app.id}/screenshot`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        setModalScreenshotErr(errJson?.error || `Screenshot unavailable (HTTP ${res.status}).`);
        return;
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      setScreenshotUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return objUrl;
      });
    } catch {
      setModalScreenshotErr('Unable to fetch screenshot from CSC1.TOP provider.');
    } finally {
      setScreenshotLoading(false);
    }
  }

  async function openResultModal(app: ApplicationRecord) {
    setScreenshotError('');
    setModalScreenshotErr('');
    clearScreenshotObjectUrl();
    setResultModalApp(app);
    setResultLoading(true);
    setResultFetchMeta(null);

    try {
      const res = await apiRequest<LiveResultResponse>(`/api/customer/applications/${app.id}/result`, {
        token,
      });
      setResultModalApp(res.application);
      setResultFetchMeta({
        liveFetched: res.liveFetched,
        outcome: res.outcome,
        error: res.error,
      });
      onRefresh();
      if (res.application.status === 'SUCCESS') {
        void loadScreenshotIntoModal(res.application);
      }
    } catch (err) {
      setResultFetchMeta({
        liveFetched: false,
        outcome: 'ERROR',
        error: (err as Error).message,
      });
      if (app.status === 'SUCCESS') {
        void loadScreenshotIntoModal(app);
      }
    } finally {
      setResultLoading(false);
    }
  }

  async function downloadScreenshotPng(app: ApplicationRecord) {
    setScreenshotError('');
    try {
      const res = await fetch(`/api/customer/applications/${app.id}/screenshot?download=1`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        setScreenshotError(errJson?.error || `Screenshot unavailable (HTTP ${res.status}).`);
        return;
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `ll-screenshot-${app.applicationNumber}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch {
      setScreenshotError('Unable to download screenshot from provider.');
    }
  }

  function renderResultHighlight(a: ApplicationRecord) {
    const entries = a.resultFields ? Object.entries(a.resultFields) : [];
    const highlightKeys = entries.filter(([k]) =>
      /^(result|exam_result|result_status|score|marks|obtained_marks|percentage|message|remark|remarks|otp|new_password)$/i.test(k)
    );
    return (
      <div className="space-y-1">
        <div className="text-emerald-300 font-medium">
          {a.resultSummary || a.providerRawStatus || 'Completed'}
        </div>
        {highlightKeys.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {highlightKeys.slice(0, 4).map(([k, v]) => (
              <span
                key={k}
                className="inline-block rounded bg-slate-800/90 border border-slate-700 px-2 py-0.5 text-[11px] font-mono-num text-slate-200"
              >
                {k}: {v}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-[#0F172A] rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={() => setTab('pending')}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'pending' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Pending ({pendingApps.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('success')}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'success' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Success ({successApps.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('failed')}
            className={`px-4 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === 'failed' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Failed ({failedApps.length})
          </button>
        </div>

        <button
          type="button"
          onClick={syncNow}
          disabled={syncing || pendingApps.length === 0}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-semibold text-white transition-colors whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Checking Status...' : 'Refresh Status'}</span>
        </button>
      </div>

      {syncNote && (
        <div role="status" className="rounded-xl bg-blue-500/10 border border-blue-500/30 px-4 py-3 text-xs text-blue-200 flex items-center justify-between gap-2">
          <span>{syncNote}</span>
          <button type="button" onClick={() => setSyncNote('')} className="text-slate-300 hover:text-white text-[11px]">Dismiss</button>
        </div>
      )}

      {screenshotError && (
        <div role="alert" className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300">
          {screenshotError}
        </div>
      )}

      <div className="surface-elevated rounded-xl overflow-hidden">
        {visibleApps.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No applications in the {tab} queue.
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="md:hidden divide-y divide-slate-800/70">
              {visibleApps.map((a) => (
                <div key={a.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono-num font-semibold text-white text-sm">{a.applicationNumber}</div>
                      <div className="text-xs text-slate-400">
                        {a.serviceType === 'LL_EXAM' ? 'LL Exam Apply' : 'Password Reset'} ·{' '}
                        <span className="font-mono-num text-slate-200">₹{a.customerPriceSnapshot.toFixed(2)}</span>
                      </div>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>
                  <div className="text-xs font-mono-num text-slate-400">
                    {a.internalOrderId} · {a.providerOrderId || 'Awaiting provider ID'}
                  </div>
                  {tab === 'pending' && (
                    <div className="text-xs text-slate-400 font-mono-num">
                      Sync: {a.lastSyncedAt ? new Date(a.lastSyncedAt).toLocaleString() : 'Queued'}
                      {a.resultSummary && <div className="text-sky-300 mt-1">{a.resultSummary}</div>}
                      {a.failureReason && <div className="text-amber-300 mt-1">{a.failureReason}</div>}
                    </div>
                  )}
                  {tab === 'success' && (
                    <div className="space-y-2 pt-1">
                      <div className="text-xs">{renderResultHighlight(a)}</div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void openResultModal(a)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Result</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void downloadScreenshotPng(a)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/30 text-emerald-300 text-xs font-medium"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download PNG</span>
                        </button>
                      </div>
                    </div>
                  )}
                  {tab === 'failed' && (
                    <div className="text-xs space-y-1.5">
                      <div className="text-rose-300">{a.failureReason || 'Confirmed provider failure'}</div>
                      <div className="text-emerald-400 font-mono-num">
                        Refund: {a.refundStatus} · ₹{a.customerPriceSnapshot.toFixed(2)} · {a.refundTxnId || '-'}
                      </div>
                      <button
                        type="button"
                        onClick={() => void openResultModal(a)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-800 text-slate-200 text-[11px]"
                      >
                        <FileText className="w-3 h-3" />
                        <span>API Details</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-slate-400">
                  <tr>
                    <th className="p-3.5">Application No</th>
                    <th className="p-3.5">Order IDs</th>
                    <th className="p-3.5">Service</th>
                    <th className="p-3.5 text-right">Amount</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">
                      {tab === 'success' ? 'API Result & Screenshot' : tab === 'failed' ? 'Failure & Refund' : 'Timing'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {visibleApps.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="p-3.5 font-mono-num font-semibold text-white whitespace-nowrap">
                        {a.applicationNumber}
                      </td>
                      <td className="p-3.5 font-mono-num text-xs">
                        <div className="text-slate-200">{a.internalOrderId}</div>
                        <div className="text-slate-500">{a.providerOrderId || 'Awaiting provider ID'}</div>
                      </td>
                      <td className="p-3.5 text-xs text-slate-300 whitespace-nowrap">
                        {a.serviceType === 'LL_EXAM' ? 'LL Exam Apply' : 'Password Reset'}
                      </td>
                      <td className="p-3.5 text-right font-mono-num text-slate-100 whitespace-nowrap">
                        ₹{a.customerPriceSnapshot.toFixed(2)}
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        <StatusBadge status={a.status} />
                        {a.providerRawStatus && (
                          <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                            Provider: {a.providerRawStatus}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5 text-xs">
                        {tab === 'pending' && (
                          <div className="text-slate-400 font-mono-num">
                            <div>Sub: {new Date(a.createdAt).toLocaleString()}</div>
                            <div>Sync: {a.lastSyncedAt ? new Date(a.lastSyncedAt).toLocaleString() : 'Queued'}</div>
                            {a.resultSummary && <div className="text-sky-300 mt-1">{a.resultSummary}</div>}
                            {a.failureReason && <div className="text-amber-300 mt-1">{a.failureReason}</div>}
                          </div>
                        )}
                        {tab === 'success' && (
                          <div className="space-y-2">
                            {renderResultHighlight(a)}
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void openResultModal(a)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>View Result</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void downloadScreenshotPng(a)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 text-emerald-300 font-medium whitespace-nowrap"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>Download PNG</span>
                              </button>
                            </div>
                          </div>
                        )}
                        {tab === 'failed' && (
                          <div className="space-y-1.5">
                            <div className="text-rose-300">{a.failureReason || 'Confirmed provider failure'}</div>
                            <div className="text-emerald-400 font-mono-num">
                              Refund: {a.refundStatus} · ₹{a.customerPriceSnapshot.toFixed(2)} · {a.refundTxnId || '-'}
                            </div>
                            <button
                              type="button"
                              onClick={() => void openResultModal(a)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                            >
                              <FileText className="w-3 h-3" />
                              <span>API Details</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {resultModalApp && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="API Result & Screenshot"
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="surface-glass rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3.5">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  API Result · {resultModalApp.applicationNumber}
                </h3>
                <p className="text-xs font-mono-num text-slate-400 mt-0.5">
                  {resultModalApp.internalOrderId} · Provider ID: {resultModalApp.providerOrderId || 'N/A'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={resultLoading}
                  onClick={() => void openResultModal(resultModalApp)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-xs font-semibold text-white"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${resultLoading ? 'animate-spin' : ''}`} />
                  <span>{resultLoading ? 'Fetching...' : 'Fetch Live Result'}</span>
                </button>
                <button
                  type="button"
                  aria-label="Close result modal"
                  onClick={closeResultModal}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900/80 border border-slate-800 px-4 py-3">
              <div className="flex items-center gap-3">
                <StatusBadge status={resultModalApp.status} />
                <div className="text-xs">
                  <div className="text-white font-semibold">
                    {resultModalApp.serviceType === 'LL_EXAM' ? 'LL Exam Apply' : 'Password Reset'}
                  </div>
                  <div className="text-slate-400 font-mono-num">
                    Provider Status: {resultModalApp.providerRawStatus || '-'}
                  </div>
                </div>
              </div>
              {resultFetchMeta && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium ${
                    resultFetchMeta.liveFetched ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {resultFetchMeta.liveFetched
                      ? 'Fetched Live from CSC1.TOP API'
                      : `Cached (${resultFetchMeta.outcome})`}
                  </span>
                </span>
              )}
            </div>

            {resultFetchMeta?.error && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-200">
                Live API note: {resultFetchMeta.error}
              </div>
            )}

            {resultModalApp.status === 'SUCCESS' && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 space-y-1">
                <div className="text-[11px] uppercase tracking-wider text-emerald-300/80 font-semibold">
                  Provider Result Summary
                </div>
                <div className="text-sm font-semibold text-emerald-200">
                  {resultModalApp.resultSummary || resultModalApp.providerRawStatus || 'Completed'}
                </div>
              </div>
            )}

            {resultModalApp.status === 'FAILED' && resultModalApp.failureReason && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 space-y-1">
                <div className="text-[11px] uppercase tracking-wider text-rose-300/80 font-semibold">
                  Provider Failure Reason
                </div>
                <div className="text-sm font-semibold text-rose-200">{resultModalApp.failureReason}</div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-300">API Result Details</div>
              {resultModalApp.resultFields && Object.keys(resultModalApp.resultFields).length > 0 ? (
                <div className="rounded-xl border border-slate-800 divide-y divide-slate-800/80 bg-slate-900/60">
                  {Object.entries(resultModalApp.resultFields).map(([k, v]) => (
                    <div key={k} className="px-3.5 py-2 flex items-start justify-between gap-4 text-xs">
                      <span className="font-mono-num text-slate-400 shrink-0">{k}</span>
                      <span className="font-mono-num text-slate-100 text-right break-all">{v}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 px-4 py-3 text-xs text-slate-400">
                  {resultLoading
                    ? 'Fetching latest fields from CSC1.TOP API...'
                    : 'No extra result fields returned by the provider status API yet.'}
                </div>
              )}
            </div>

            {resultModalApp.status === 'SUCCESS' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">Result Screenshot (CSC1.TOP)</span>
                  <button
                    type="button"
                    onClick={() => void downloadScreenshotPng(resultModalApp)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PNG</span>
                  </button>
                </div>

                {screenshotLoading ? (
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-xs text-slate-400">
                    Fetching result screenshot from CSC1.TOP API...
                  </div>
                ) : screenshotUrl ? (
                  <img
                    src={screenshotUrl}
                    alt={`Result screenshot for ${resultModalApp.applicationNumber}`}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950"
                  />
                ) : modalScreenshotErr ? (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                    {modalScreenshotErr}
                  </div>
                ) : null}
              </div>
            )}

            {resultModalApp.resultPayloadRedacted && (
              <details className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs">
                <summary className="cursor-pointer font-medium text-slate-300">
                  Raw API Response (Redacted)
                </summary>
                <pre className="mt-2 overflow-x-auto text-[11px] font-mono-num text-slate-400 whitespace-pre-wrap break-all">
                  {resultModalApp.resultPayloadRedacted}
                </pre>
              </details>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
