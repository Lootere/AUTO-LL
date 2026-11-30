import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import Swal from 'sweetalert2';
import { CheckCircle2, Crop, Image as ImageIcon, ShieldCheck, Upload } from 'lucide-react';
import { apiRequest } from '../api/client';
import { normalizeDobInput } from '../domain/ledger';
import type { ApplicationRecord, PortalSettings } from '../domain/types';
import { PhotoCropperModal } from './PhotoCropperModal';

interface ServicesViewProps {
  mode: 'll-exam' | 'password-reset';
  token: string;
  walletBalance: number;
  settings: PortalSettings;
  onSubmitted: () => void;
}

interface SubmitApplicationResponse {
  application: ApplicationRecord;
  walletBalance: number;
  apiSubmit?: {
    ok: boolean;
    rejected?: boolean;
    httpStatus: number | null;
    providerOrderId?: string | null;
    message?: string | null;
  };
}

export function ServicesView({
  mode,
  token,
  walletBalance,
  settings,
  onSubmitted,
}: ServicesViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [appNumber, setAppNumber] = useState('');
  const [dob, setDob] = useState('');
  const [portalPassword, setPortalPassword] = useState('');
  const [rawPhotoSrc, setRawPhotoSrc] = useState<string | null>(null);
  const [showCropper, setShowCropper] = useState(false);
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoName, setPhotoName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const fee = mode === 'll-exam' ? settings.llExamPrice : settings.passwordResetPrice;
  const insufficient = walletBalance < fee;

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/jpg', 'image/webp'].includes(file.type)) {
      setError('Only JPG, JPEG, PNG, or WEBP images are allowed.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Selected image file must be under 10 MB before cropping.');
      return;
    }
    setPhotoName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawPhotoSrc(reader.result);
        setShowCropper(true);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError('');

    if (mode === 'll-exam' && !photoDataUrl) {
      setError('Applicant photo upload and crop is mandatory before submitting LL Exam.');
      return;
    }

    if (insufficient) {
      setError(`Insufficient wallet balance. Required ₹${fee.toFixed(2)}, available ₹${walletBalance.toFixed(2)}.`);
      return;
    }

    const normalizedDob = mode === 'll-exam' ? normalizeDobInput(dob) : '';
    if (mode === 'll-exam' && normalizedDob !== dob) {
      setDob(normalizedDob);
    }

    const confirm = await Swal.fire({
      title: mode === 'll-exam' ? 'Confirm LL Exam Application' : 'Confirm Password Reset',
      html: `<div style="text-align:left;font-size:13px;color:#cbd5e1">
        <div><strong>Application No:</strong> ${appNumber.trim().toUpperCase()}</div>
        ${mode === 'll-exam' ? `<div><strong>DOB:</strong> ${normalizedDob}</div>` : ''}
        <div><strong>Operation:</strong> ${mode === 'll-exam' ? 'CSC1.TOP Exam (type=exam)' : 'CSC1.TOP Resend / Reset (type=resend)'}</div>
        <div><strong>Wallet Debit:</strong> ₹${fee.toFixed(2)}</div>
        <div><strong>Balance After:</strong> ₹${(walletBalance - fee).toFixed(2)}</div>
      </div>`,
      icon: 'question',
      background: '#0F172A',
      color: '#F1F5F9',
      showCancelButton: true,
      confirmButtonColor: '#2563EB',
      cancelButtonColor: '#334155',
      confirmButtonText: `Pay ₹${fee.toFixed(2)} & Submit`,
    });

    if (!confirm.isConfirmed) return;

    setBusy(true);
    try {
      const res = await apiRequest<SubmitApplicationResponse>('/api/customer/applications', {
        method: 'POST',
        token,
        body:
          mode === 'll-exam'
            ? {
                serviceType: 'LL_EXAM',
                applicationNumber: appNumber.trim(),
                dob: normalizedDob,
                portalPassword,
                customPhoto: photoDataUrl,
              }
            : {
                serviceType: 'PASSWORD_RESET',
                applicationNumber: appNumber.trim(),
              },
      });

      const app = res.application;
      if (res.apiSubmit?.rejected || app.status === 'FAILED') {
        const msg = res.apiSubmit?.message || app.failureReason || 'Provider rejected this submission.';
        setError(`Provider API rejected submission: ${msg} (${app.refundStatus === 'REFUNDED' ? 'Amount auto-refunded to wallet' : 'Check Applications'}).`);
        await Swal.fire({
          title: 'Provider Rejected Submission',
          text: `${msg}${app.refundStatus === 'REFUNDED' ? ` — ₹${app.customerPriceSnapshot.toFixed(2)} refunded to your wallet.` : ''}`,
          icon: 'error',
          background: '#0F172A',
          color: '#F1F5F9',
          confirmButtonColor: '#E11D48',
        });
        onSubmitted();
        return;
      }

      if (!app.providerOrderId) {
        const msg = res.apiSubmit?.message || app.failureReason || 'Provider did not return an Order ID.';
        await Swal.fire({
          title: 'Queued for Review',
          text: `Order ${app.internalOrderId} was recorded, but CSC1.TOP did not return a provider order ID: ${msg}`,
          icon: 'warning',
          background: '#0F172A',
          color: '#F1F5F9',
          confirmButtonColor: '#D97706',
        });
        onSubmitted();
        return;
      }

      await Swal.fire({
        title: 'Submitted to CSC1.TOP',
        text: `Order ${app.internalOrderId} submitted successfully (Provider ID: ${app.providerOrderId}). Tracking live status automatically.`,
        icon: 'success',
        background: '#0F172A',
        color: '#F1F5F9',
        confirmButtonColor: '#2563EB',
      });
      onSubmitted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid lg:grid-cols-12 gap-6 max-w-5xl">
      <div className="lg:col-span-8 surface-glass rounded-2xl p-6 space-y-5">
        <div className="border-b border-slate-800 pb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              {mode === 'll-exam' ? 'LL Exam Apply' : 'PASSWORD RESET'}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {mode === 'll-exam'
                ? 'Submit Learner Licence exam request via CSC1.TOP (type=exam) with cropped photo.'
                : 'Submit Password Reset / Resend OTP request via CSC1.TOP (type=resend).'}
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-xs text-slate-400">Customer Price</div>
            <div className="text-2xl font-bold font-mono-num text-blue-400">₹{fee.toFixed(2)}</div>
          </div>
        </div>

        {error && (
          <div role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="svc-appno" className="block text-xs font-medium text-slate-300 mb-1.5">
              Application Number
            </label>
            <input
              id="svc-appno"
              type="text"
              required
              placeholder="e.g. 5185912026"
              value={appNumber}
              onChange={(e) => setAppNumber(e.target.value)}
              className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2.5 text-sm text-white font-mono-num focus:outline-none focus:border-blue-500"
            />
          </div>

          {mode === 'll-exam' && (
            <>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="svc-dob" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Date of Birth (DD-MM-YYYY)
                  </label>
                  <input
                    id="svc-dob"
                    type="text"
                    required
                    placeholder="05-04-2002"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2.5 text-sm text-white font-mono-num focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="svc-pass" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Applicant-Authorized Portal Password
                  </label>
                  <input
                    id="svc-pass"
                    type="password"
                    required
                    value={portalPassword}
                    onChange={(e) => setPortalPassword(e.target.value)}
                    className="w-full rounded-lg bg-slate-900/90 border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="svc-photo" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Applicant Photo <span className="text-rose-400">*</span> (Mandatory · JPG/PNG · Auto-opens cropper · Max {settings.maxPhotoSizeKb} KB)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label
                    htmlFor="svc-photo"
                    className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-white transition-colors"
                  >
                    <Upload className="w-4 h-4 text-blue-400" />
                    <span>{photoDataUrl ? 'Upload Different Photo' : 'Upload & Crop Photo'}</span>
                  </label>
                  <input
                    ref={fileInputRef}
                    id="svc-photo"
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                  {rawPhotoSrc && (
                    <button
                      type="button"
                      onClick={() => setShowCropper(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/30 text-xs font-medium text-blue-300"
                    >
                      <Crop className="w-3.5 h-3.5" />
                      <span>Re-crop Photo</span>
                    </button>
                  )}
                  {photoName && <span className="text-xs text-slate-300 font-mono-num">{photoName}</span>}
                </div>
                {photoDataUrl ? (
                  <div className="mt-3 flex items-center gap-4">
                    <img
                      src={photoDataUrl}
                      alt="Cropped applicant photo preview"
                      className="w-24 h-28 rounded-xl object-cover border border-slate-700"
                    />
                    <span className="text-xs text-emerald-400 inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Cropped JPEG ready for encrypted CSC1.TOP API submission</span>
                    </span>
                  </div>
                ) : (
                  <div className="mt-3 w-24 h-28 rounded-xl bg-slate-900/70 border border-dashed border-slate-700 flex flex-col items-center justify-center text-slate-500 text-center px-2">
                    <ImageIcon className="w-5 h-5 mb-1" />
                    <span className="text-[11px]">Photo Required</span>
                  </div>
                )}
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={busy || (mode === 'll-exam' && !settings.llExamEnabled)}
            className="w-full rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed py-3 text-sm font-semibold text-white transition-colors"
          >
            {busy ? 'Submitting Order...' : `Review & Submit (₹${fee.toFixed(2)})`}
          </button>
        </form>
      </div>

      {showCropper && rawPhotoSrc && (
        <PhotoCropperModal
          imageSrc={rawPhotoSrc}
          maxPhotoSizeKb={settings.maxPhotoSizeKb}
          onCancel={() => {
            setShowCropper(false);
            if (!photoDataUrl && fileInputRef.current) {
              fileInputRef.current.value = '';
              setRawPhotoSrc(null);
              setPhotoName('');
            }
          }}
          onConfirm={(croppedDataUrl) => {
            setPhotoDataUrl(croppedDataUrl);
            setShowCropper(false);
          }}
        />
      )}

      <aside className="lg:col-span-4 space-y-4">
        <div className="surface-elevated rounded-2xl p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-white">Price Breakdown</h3>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between text-slate-300">
              <span>Service</span>
              <span>{mode === 'll-exam' ? 'LL Exam Apply' : 'Password Reset'}</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Current Service Fee</span>
              <span className="font-mono-num">₹{fee.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Wallet Balance</span>
              <span className="font-mono-num">₹{walletBalance.toFixed(2)}</span>
            </div>
            <div className="border-t border-slate-800 pt-2 flex justify-between font-semibold text-white">
              <span>Balance After</span>
              <span className={`font-mono-num ${insufficient ? 'text-rose-400' : 'text-emerald-400'}`}>
                ₹{(walletBalance - fee).toFixed(2)}
              </span>
            </div>
          </div>
          <p className="text-[11px] text-slate-400 pt-1">
            Price is locked against this order at submission. Future admin price updates will not alter existing applications.
          </p>
        </div>

        <div className="surface-elevated rounded-2xl p-5 space-y-2 text-xs text-slate-400">
          <div className="flex items-center gap-2 text-slate-200 font-semibold">
            <ShieldCheck className="w-4 h-4 text-blue-400" />
            <span>Privacy &amp; Auto-Refund Guarantee</span>
          </div>
          <p>
            API credentials remain strictly on the server. If the provider confirms a FAILED status, ₹{fee.toFixed(2)} is automatically credited back to your wallet once.
          </p>
        </div>
      </aside>
    </div>
  );
}
