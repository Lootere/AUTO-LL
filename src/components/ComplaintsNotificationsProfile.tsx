import { useState, type FormEvent } from 'react';
import { Bell, CheckCheck, ExternalLink, MessageSquare, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../api/client';
import type {
  ApplicationRecord,
  ComplaintRecord,
  NotificationRecord,
  PortalSettings,
  UserRecord,
} from '../domain/types';
import { StatusBadge } from './StatusBadge';

export function ComplaintsView({
  token,
  applications,
  complaints,
  onRefresh,
}: {
  token: string;
  applications: ApplicationRecord[];
  complaints: ComplaintRecord[];
  onRefresh: () => void;
}) {
  const [category, setCategory] = useState<'APPLICATION_DELAY' | 'PAYMENT_ISSUE' | 'REFUND_DISPUTE' | 'SCREENSHOT_ISSUE' | 'OTHER'>('APPLICATION_DELAY');
  const [applicationId, setApplicationId] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiRequest('/api/customer/complaints', {
        method: 'POST',
        token,
        body: {
          category,
          applicationId: applicationId ? Number(applicationId) : null,
          subject,
          description,
          attachmentName: attachmentName || null,
        },
      });
      setSubject('');
      setDescription('');
      setAttachmentName('');
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      <form onSubmit={handleSubmit} className="lg:col-span-5 surface-glass rounded-2xl p-6 space-y-4 h-fit">
        <h2 className="font-display text-base font-semibold text-white">Submit Complaint</h2>
        {error && (
          <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="cmp-cat" className="block text-xs text-slate-300 mb-1">Category</label>
          <select
            id="cmp-cat"
            value={category}
            onChange={(e) => setCategory(e.target.value as typeof category)}
            className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
          >
            <option value="APPLICATION_DELAY">Application Delay</option>
            <option value="PAYMENT_ISSUE">Payment Issue</option>
            <option value="REFUND_DISPUTE">Refund Dispute</option>
            <option value="SCREENSHOT_ISSUE">Screenshot Issue</option>
            <option value="OTHER">Other</option>
          </select>
        </div>
        <div>
          <label htmlFor="cmp-app" className="block text-xs text-slate-300 mb-1">Related Application (Optional)</label>
          <select
            id="cmp-app"
            value={applicationId}
            onChange={(e) => setApplicationId(e.target.value)}
            className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
          >
            <option value="">General / Not linked</option>
            {applications.map((a) => (
              <option key={a.id} value={a.id}>
                {a.internalOrderId} · {a.applicationNumber}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="cmp-subj" className="block text-xs text-slate-300 mb-1">Subject</label>
          <input
            id="cmp-subj"
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
          />
        </div>
        <div>
          <label htmlFor="cmp-desc" className="block text-xs text-slate-300 mb-1">Description</label>
          <textarea
            id="cmp-desc"
            rows={4}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white"
          />
        </div>
        <div>
          <label htmlFor="cmp-file" className="block text-xs text-slate-300 mb-1">Optional Attachment</label>
          <input
            id="cmp-file"
            type="file"
            accept="image/*,.pdf"
            onChange={(e) => setAttachmentName(e.target.files?.[0]?.name || '')}
            className="w-full text-xs text-slate-400"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 py-2.5 text-sm font-semibold text-white"
        >
          {busy ? 'Submitting...' : 'Submit Complaint'}
        </button>
      </form>

      <div className="lg:col-span-7 space-y-4">
        {complaints.length === 0 ? (
          <div className="surface-elevated rounded-xl p-10 text-center text-sm text-slate-400">
            No complaints filed.
          </div>
        ) : (
          complaints.map((c) => (
            <div key={c.id} className="surface-elevated rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-white text-sm">{c.subject}</h3>
                <StatusBadge status={c.status} />
              </div>
              <div className="text-xs text-slate-400 font-mono-num">
                {c.complaintCode} · {c.category} {c.internalOrderId ? `· ${c.internalOrderId}` : ''} ·{' '}
                {new Date(c.createdAt).toLocaleString()}
              </div>
              <p className="text-sm text-slate-300">{c.description}</p>
              {c.replies.length > 0 && (
                <div className="pt-3 border-t border-slate-800 space-y-2">
                  {c.replies.map((r) => (
                    <div key={r.id} className="rounded-lg bg-slate-900/80 border border-slate-800 p-3 text-xs">
                      <div className="flex items-center justify-between text-blue-300 font-medium mb-1">
                        <span className="inline-flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>{r.senderType} Reply</span>
                        </span>
                        <span className="text-slate-500 font-mono-num">{new Date(r.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="text-slate-200">{r.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function NotificationsView({
  token,
  notifications,
  onRefresh,
}: {
  token: string;
  notifications: NotificationRecord[];
  onRefresh: () => void;
}) {
  async function markAllRead() {
    await apiRequest('/api/customer/notifications/read-all', { method: 'POST', token });
    onRefresh();
  }

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-xs text-slate-400">
          {notifications.filter((n) => !n.isRead).length} unread notifications
        </div>
        <button
          type="button"
          onClick={markAllRead}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
        >
          <CheckCheck className="w-3.5 h-3.5" />
          <span>Mark All as Read</span>
        </button>
      </div>

      {notifications.length === 0 ? (
        <div className="surface-elevated rounded-xl p-10 text-center text-sm text-slate-400">
          No notifications yet.
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`rounded-xl p-4 border ${
                n.isRead ? 'bg-[#0F172A] border-slate-800/70' : 'bg-[#131F3A] border-blue-500/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1">
                <span className="inline-flex items-center gap-1.5 text-blue-300 font-medium">
                  <Bell className="w-3.5 h-3.5" />
                  <span>{n.type}</span>
                </span>
                <span className="font-mono-num">{new Date(n.createdAt).toLocaleString()}</span>
              </div>
              <div className="font-semibold text-sm text-white">{n.title}</div>
              <p className="text-xs text-slate-300 mt-1">{n.message}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProfileAndSupportView({
  token,
  user,
  settings,
  onRefresh,
}: {
  token: string;
  user: Omit<UserRecord, 'passwordHash'>;
  settings: PortalSettings;
  onRefresh: () => void;
}) {
  const [fullName, setFullName] = useState(user.fullName);
  const [email, setEmail] = useState(user.email || '');
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaved('');
    setError('');
    try {
      await apiRequest('/api/customer/profile', {
        method: 'PATCH',
        token,
        body: { fullName, email },
      });
      setSaved('Profile updated successfully.');
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="grid lg:grid-cols-12 gap-6 max-w-5xl">
      <form onSubmit={handleSave} className="lg:col-span-7 surface-glass rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-white">Customer Profile</h2>
        {saved && <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-300">{saved}</div>}
        {error && <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300">{error}</div>}
        <div>
          <label htmlFor="prof-name" className="block text-xs text-slate-300 mb-1">Full Name</label>
          <input
            id="prof-name"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm text-white"
          />
        </div>
        <div>
          <label htmlFor="prof-mob" className="block text-xs text-slate-300 mb-1">Mobile Number</label>
          <input
            id="prof-mob"
            type="text"
            disabled
            value={user.mobile}
            className="w-full rounded-lg bg-slate-900/50 border border-slate-800 px-3.5 py-2.5 text-sm text-slate-400 font-mono-num"
          />
        </div>
        <div>
          <label htmlFor="prof-email" className="block text-xs text-slate-300 mb-1">Email Address</label>
          <input
            id="prof-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm text-white"
          />
        </div>
        <button type="submit" className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white">
          Save Profile
        </button>
      </form>

      <div className="lg:col-span-5 space-y-4">
        <div className="surface-elevated rounded-2xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">Support &amp; External Portals</h3>
          <a
            href={settings.whatsappSupportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between p-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-200"
          >
            <span>WhatsApp Support ({settings.whatsappSupportNumber})</span>
            <ExternalLink className="w-3.5 h-3.5 text-blue-400" />
          </a>
          <a
            href={settings.whatsappGroupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between p-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-200"
          >
            <span>Join Official WhatsApp Group</span>
            <ExternalLink className="w-3.5 h-3.5 text-blue-400" />
          </a>
          <a
            href={settings.printPortalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between p-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-200"
          >
            <span>Open Print Portal</span>
            <ExternalLink className="w-3.5 h-3.5 text-blue-400" />
          </a>
        </div>

        <div className="surface-elevated rounded-2xl p-5 space-y-2 text-xs text-slate-400">
          <div className="flex items-center gap-2 text-white font-semibold">
            <ShieldCheck className="w-4 h-4 text-blue-400" />
            <span>Data Retention Policy</span>
          </div>
          <p>
            Applicant DOB, portal password, and uploaded photos are encrypted using AES-256-GCM while processing and purged automatically once an order reaches a terminal status or after {settings.sensitiveRetentionHours} hours.
          </p>
        </div>
      </div>
    </div>
  );
}
