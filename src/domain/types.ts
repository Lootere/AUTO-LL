export type ServiceType = 'LL_EXAM' | 'PASSWORD_RESET';

export type ApplicationStatus =
  | 'SUBMITTING'
  | 'PENDING'
  | 'PENDING_REVIEW'
  | 'SUCCESS'
  | 'FAILED';

export type RefundStatus = 'NONE' | 'ELIGIBLE' | 'REFUNDED';

export type WalletTxnType =
  | 'DEPOSIT'
  | 'SERVICE_DEBIT'
  | 'AUTO_REFUND'
  | 'ADMIN_CREDIT'
  | 'ADMIN_DEBIT';

export type ComplaintStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'REJECTED';

export type PaymentOrderStatus = 'CREATED' | 'PENDING' | 'COMPLETED' | 'FAILED' | 'EXPIRED';

export interface UserRecord {
  id: number;
  fullName: string;
  mobile: string;
  email: string | null;
  passwordHash: string;
  status: 'ACTIVE' | 'BLOCKED';
  walletBalance: number;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface WalletTransactionRecord {
  id: number;
  userId: number;
  txnRef: string;
  idempotencyKey: string;
  txnType: WalletTxnType;
  direction: 'CREDIT' | 'DEBIT';
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  status: 'COMPLETED' | 'PENDING' | 'REVERSED';
  referenceType: string | null;
  referenceId: string | null;
  description: string;
  createdAt: string;
}

export interface ApplicationRecord {
  id: number;
  userId: number;
  internalOrderId: string;
  providerOrderId: string | null;
  serviceType: ServiceType;
  providerOperation: 'exam' | 'resend';
  applicationNumber: string;
  customerPriceSnapshot: number;
  providerRateSnapshot: number;
  status: ApplicationStatus;
  providerRawStatus: string | null;
  failureReason: string | null;
  resultSummary?: string | null;
  resultFields?: Record<string, string> | null;
  resultPayloadRedacted?: string | null;
  refundStatus: RefundStatus;
  refundTxnId: string | null;
  providerRefundReconciled: 'PENDING_CHECK' | 'CONFIRMED_BY_PROVIDER' | 'MISMATCH' | 'N/A';
  screenshotAvailable: boolean;
  sensitivePurgedAt: string | null;
  lastSyncedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface PaymentOrderRecord {
  id: number;
  userId: number;
  merchantOrderId: string;
  gatewayOrderId: string | null;
  amount: number;
  paymentUrl: string | null;
  status: PaymentOrderStatus;
  gatewayTxnStatus: string | null;
  gatewayReference: string | null;
  walletCredited: boolean;
  createdAt: string;
  verifiedAt: string | null;
}

export interface ComplaintReplyRecord {
  id: number;
  senderType: 'CUSTOMER' | 'ADMIN';
  message: string;
  createdAt: string;
}

export interface ComplaintRecord {
  id: number;
  complaintCode: string;
  userId: number;
  applicationId: number | null;
  internalOrderId: string | null;
  category: 'APPLICATION_DELAY' | 'PAYMENT_ISSUE' | 'REFUND_DISPUTE' | 'SCREENSHOT_ISSUE' | 'OTHER';
  subject: string;
  description: string;
  attachmentName: string | null;
  status: ComplaintStatus;
  replies: ComplaintReplyRecord[];
  createdAt: string;
}

export interface NotificationRecord {
  id: number;
  userId: number;
  type: string;
  title: string;
  message: string;
  referenceId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: number;
  actorType: 'ADMIN' | 'SYSTEM' | 'CUSTOMER';
  actorId: number | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  reason: string | null;
  createdAt: string;
}

export interface PortalSettings {
  siteName: string;
  llExamPrice: number;
  llExamProviderRate: number;
  llExamEnabled: boolean;
  passwordResetPrice: number;
  passwordResetProviderRate: number;
  passwordResetEnabled: boolean;
  passwordResetVerifiedWithProvider: boolean;
  whatsappSupportUrl: string;
  whatsappSupportNumber: string;
  whatsappGroupUrl: string;
  printPortalUrl: string;
  maxPhotoSizeKb: number;
  sensitiveRetentionHours: number;
  llApiBaseUrl: string;
  upiGatewayBaseUrl: string;
  llApiKeyConfigured: boolean;
  upiTokenConfigured: boolean;
}

export interface ApiLogRecord {
  id: number;
  provider: 'CSC_LL_API' | 'UPI_GATEWAY';
  endpoint: string;
  method: string;
  referenceId: string | null;
  providerOrderId: string | null;
  httpStatus: number | null;
  outcome: 'OK' | 'API_TIMEOUT' | 'INVALID_JSON' | 'HTTP_ERROR' | 'UNKNOWN_STATUS' | 'NETWORK_ERROR';
  responseRedacted: string;
  errorMessage: string | null;
  durationMs: number;
  createdAt: string;
}
