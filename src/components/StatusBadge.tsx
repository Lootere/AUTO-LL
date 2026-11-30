import { AlertTriangle, CheckCircle2, Clock, RefreshCw, ShieldAlert } from 'lucide-react';
import type { ApplicationStatus, ComplaintStatus, PaymentOrderStatus } from '../domain/types';

type AnyStatus = ApplicationStatus | ComplaintStatus | PaymentOrderStatus | 'ACTIVE' | 'BLOCKED' | 'REFUNDED' | 'NONE' | 'ELIGIBLE';

export function StatusBadge({ status }: { status: AnyStatus }) {
  switch (status) {
    case 'SUCCESS':
    case 'COMPLETED':
    case 'RESOLVED':
    case 'ACTIVE':
    case 'REFUNDED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'FAILED':
    case 'REJECTED':
    case 'BLOCKED':
    case 'EXPIRED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'PENDING_REVIEW':
    case 'IN_PROGRESS':
    case 'ELIGIBLE':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'SUBMITTING':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-300">
          <RefreshCw className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-300">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>{status}</span>
        </span>
      );
  }
}
