import type {
  ApplicationRecord,
  ApplicationStatus,
  PortalSettings,
  ServiceType,
  WalletTransactionRecord,
  WalletTxnType,
} from './types';

export function roundCurrency(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function isValidIndianMobile(mobile: string): boolean {
  return /^[6-9][0-9]{9}$/.test(mobile.trim());
}

export function normalizeDobInput(raw: string): string {
  const trimmed = raw.trim().replace(/[/.]/g, '-');
  const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(trimmed);
  if (!m) return raw.trim();
  const dd = m[1].padStart(2, '0');
  const mm = m[2].padStart(2, '0');
  return `${dd}-${mm}-${m[3]}`;
}

export function normalizeLlApiBaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/+(ll_submit|ll_status|ll_screenshot|balance)\.php(\?.*)?$/i, '')
    .replace(/\/+$/, '');
}

export function isValidDobDdMmYyyy(dob: string): boolean {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dob.trim());
  if (!m) return false;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (year < 1920 || year > 2020 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function isValidApplicationNumber(appNo: string): boolean {
  return /^[A-Z0-9\-\/]{5,40}$/i.test(appNo.trim());
}

export function normalizeProviderStatus(raw: string): ApplicationStatus {
  return parseStatusToken(raw) ?? 'PENDING';
}

export function parseStatusToken(raw: string): ApplicationStatus | null {
  const s = raw.trim().toUpperCase();
  if (!s) return null;

  // Envelope tokens (e.g. "OK", "TRUE") do not represent order completion by themselves
  if (s === 'OK' || s === 'TRUE' || s === 'FALSE') {
    return null;
  }

  if (
    [
      'SUCCESS',
      'COMPLETED',
      'APPROVED',
      'DONE',
      'PASSED',
      'PASS',
      'FINISHED',
      'EXAM_COMPLETED',
      'EXAM_PASSED',
      'EXAM_DONE',
      'RESULT_DECLARED',
    ].includes(s)
  ) {
    return 'SUCCESS';
  }
  if (
    [
      'FAILED',
      'FAILURE',
      'FAIL',
      'REJECTED',
      'REJECT',
      'CANCELLED',
      'CANCELED',
      'DECLINED',
      'ABORTED',
      'EXPIRED',
      'AUTO_REFUNDED',
      'AUTO-REFUNDED',
      'AUTO REFUNDED',
      'REFUNDED',
      'ORDER_FAILED',
      'ORDER_REJECTED',
      'EXAM_FAILED',
    ].includes(s)
  ) {
    return 'FAILED';
  }
  if (['REVIEW', 'UNDER_REVIEW', 'PENDING_REVIEW', 'MANUAL_REVIEW'].includes(s)) {
    return 'PENDING_REVIEW';
  }
  if (['SUBMITTING'].includes(s)) {
    return 'SUBMITTING';
  }
  if (
    ['PENDING', 'PROCESSING', 'IN_PROGRESS', 'IN PROGRESS', 'QUEUED', 'WAITING', 'SUBMITTED', 'UNDER_PROCESS', 'OPEN', 'INITIATED', 'RUNNING'].includes(s)
  ) {
    return 'PENDING';
  }

  // Compound status text returned by provider (e.g. "REJECTED - PLEASE ENTER A VALID CAPTCHA", "FAILED (AUTO REFUNDED)")
  if (/\b(REJECTED|REJECT|FAILED|FAILURE|DECLINED|CANCELLED|CANCELED|AUTO[-_ ]?REFUNDED|REFUNDED)\b/.test(s)) {
    return 'FAILED';
  }
  if (/\b(COMPLETED|APPROVED|PASSED|PASS|FINISHED|EXAM_COMPLETED|EXAM_DONE|RESULT_DECLARED)\b/.test(s)) {
    return 'SUCCESS';
  }
  if (/\b(UNDER_REVIEW|MANUAL_REVIEW|PENDING_REVIEW)\b/.test(s)) {
    return 'PENDING_REVIEW';
  }
  if (/\b(PENDING|PROCESSING|IN_PROGRESS|QUEUED|WAITING|SUBMITTED)\b/.test(s)) {
    return 'PENDING';
  }

  return null;
}

const API_AUTH_OR_LOOKUP_ERROR_PATTERN =
  /\b(INVALID\s+API\s+KEY|UNAUTHORIZED|API\s+KEY|MISSING\s+ORDER|ORDER[_\s]+NOT[_\s]+FOUND|RATE\s+LIMIT|TOO\s+MANY\s+REQUESTS|DATABASE\s+ERROR)\b/i;

const SENSITIVE_FIELD_NAME_PATTERN =
  /^(api_?key|user_?token|token|password|portal_?password|custom_?photo|photo|dob|secret)$/i;

function pickFirstString(obj: Record<string, unknown> | null | undefined, keys: string[]): string {
  if (!obj || typeof obj !== 'object') return '';
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim() !== '') {
      return val.trim();
    }
    if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val);
    }
  }
  return '';
}

function pickNestedObject(json: Record<string, unknown>): Record<string, unknown> | null {
  for (const key of ['data', 'order', 'result', 'response']) {
    const v = json[key];
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return v as Record<string, unknown>;
    }
  }
  return null;
}

function extractNonSensitiveResultFields(json: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  const visit = (obj: Record<string, unknown>, prefix: string, depth: number) => {
    for (const [k, v] of Object.entries(obj)) {
      if (SENSITIVE_FIELD_NAME_PATTERN.test(k)) continue;
      const label = prefix ? `${prefix}.${k}` : k;
      if (v === null || v === undefined) continue;
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
        const str = redactSensitiveText(String(v).trim());
        if (str !== '') {
          out[label] = str.slice(0, 400);
        }
      } else if (depth < 2 && typeof v === 'object' && !Array.isArray(v)) {
        const nextPrefix = !prefix && ['data', 'order', 'result', 'response'].includes(k) ? '' : label;
        visit(v as Record<string, unknown>, nextPrefix, depth + 1);
      }
    }
  };
  visit(json, '', 0);
  return out;
}

export function extractProviderOrderId(json: unknown): string {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return '';
  const root = json as Record<string, unknown>;
  const nested = pickNestedObject(root);
  for (const candidate of [
    root.order_id,
    root.orderId,
    root.order_no,
    nested?.order_id,
    nested?.orderId,
    nested?.order_no,
    typeof root.order === 'string' || typeof root.order === 'number' ? root.order : undefined,
    nested?.id,
    root.id,
  ]) {
    if ((typeof candidate === 'string' || typeof candidate === 'number') && String(candidate).trim() !== '') {
      return String(candidate).trim();
    }
  }
  return '';
}

export interface ParsedProviderStatus {
  recognized: boolean;
  normalizedStatus: ApplicationStatus | null;
  rawStatus: string;
  reason: string;
  resultSummary: string;
  resultFields: Record<string, string>;
  screenshotUrl: string;
  isLookupOrAuthError: boolean;
}

export function parseProviderStatusResponse(json: unknown): ParsedProviderStatus {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    return {
      recognized: false,
      normalizedStatus: null,
      rawStatus: '',
      reason: '',
      resultSummary: '',
      resultFields: {},
      screenshotUrl: '',
      isLookupOrAuthError: false,
    };
  }

  const root = json as Record<string, unknown>;
  const nested = pickNestedObject(root);

  const reasonKeys = [
    'failure_reason',
    'rejection_reason',
    'reject_reason',
    'error_message',
    'reason',
    'remark',
    'remarks',
    'status_message',
    'message',
    'msg',
    'error',
    'details',
  ];
  const reason = pickFirstString(nested, reasonKeys) || pickFirstString(root, reasonKeys);
  const resultFields = extractNonSensitiveResultFields(root);

  // Check most specific order-level status keys before generic top-level envelope `status`
  const specificStatus =
    pickFirstString(nested, ['order_status', 'application_status', 'exam_status', 'result_status', 'status', 'state']) ||
    pickFirstString(root, ['order_status', 'application_status', 'exam_status', 'result_status', 'state']);

  const topStatus = pickFirstString(root, ['status']);
  const stringResultToken =
    pickFirstString(nested, ['result', 'exam_result']) || pickFirstString(root, ['result', 'exam_result']);
  const candidateRawStatus = specificStatus || topStatus || stringResultToken;

  // Handle explicit HTTP/API lookup or key errors (e.g. { status: "error", message: "Order not found" })
  // without marking the customer order FAILED.
  const isErrorEnvelope = candidateRawStatus.toUpperCase() === 'ERROR' || Boolean(root.error && !specificStatus && !topStatus);
  if (isErrorEnvelope && (!reason || API_AUTH_OR_LOOKUP_ERROR_PATTERN.test(reason))) {
    return {
      recognized: false,
      normalizedStatus: null,
      rawStatus: candidateRawStatus || 'ERROR',
      reason: reason || 'Provider returned an API/lookup error response.',
      resultSummary: '',
      resultFields,
      screenshotUrl: '',
      isLookupOrAuthError: true,
    };
  }

  let normalized = candidateRawStatus ? parseStatusToken(candidateRawStatus) : null;

  // If top-level `status` was an API envelope like "OK" or unrecognized, check `result` / `exam_result` string
  if (!normalized && stringResultToken) {
    normalized = parseStatusToken(stringResultToken);
  }

  // Handle `{ status: "ERROR", message: "PLEASE ENTER A VALID CAPTCHA" }` if not an API auth/lookup error
  if (!normalized && candidateRawStatus.toUpperCase() === 'ERROR' && reason) {
    normalized = 'FAILED';
  }

  // Some providers send top-level `status: "SUCCESS"` / `"ok"` as API envelope while nested status is pending/failed;
  // guard against `"SUCCESS"` combined with an error reason field.
  if (normalized === 'SUCCESS' && (root.error || nested?.error || nested?.failure_reason || nested?.rejection_reason)) {
    normalized = 'FAILED';
  }

  const scoreText =
    pickFirstString(nested, ['score', 'marks', 'obtained_marks', 'percentage']) ||
    pickFirstString(root, ['score', 'marks', 'obtained_marks', 'percentage']);
  const primaryResult =
    pickFirstString(nested, ['result', 'exam_result', 'result_status', 'result_text', 'result_details', 'otp', 'new_password']) ||
    pickFirstString(root, ['result', 'exam_result', 'result_status', 'result_text', 'result_details', 'otp', 'new_password']);

  const summaryParts: string[] = [];
  if (primaryResult) summaryParts.push(primaryResult);
  if (scoreText) summaryParts.push(`Score: ${scoreText}`);
  if (reason && !summaryParts.some((p) => p.toLowerCase() === reason.toLowerCase())) {
    summaryParts.push(reason);
  }
  const resultSummary = redactSensitiveText(
    summaryParts.join(' · ') || candidateRawStatus || ''
  );

  const screenshotUrlCandidate =
    pickFirstString(nested, ['screenshot_url', 'screenshotUrl', 'image_url', 'imageUrl', 'screenshot']) ||
    pickFirstString(root, ['screenshot_url', 'screenshotUrl', 'image_url', 'imageUrl', 'screenshot']);
  const screenshotUrl = /^https?:\/\//i.test(screenshotUrlCandidate) ? screenshotUrlCandidate : '';

  return {
    recognized: normalized !== null,
    normalizedStatus: normalized,
    rawStatus: candidateRawStatus || stringResultToken,
    reason: redactSensitiveText(reason),
    resultSummary,
    resultFields,
    screenshotUrl,
    isLookupOrAuthError: false,
  };
}

export function extractScreenshotFromJson(json: unknown): {
  base64DataUrl?: string;
  imageUrl?: string;
  errorMessage?: string;
} {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    return {};
  }
  const root = json as Record<string, unknown>;
  const nested = pickNestedObject(root);
  for (const key of ['image', 'screenshot', 'screenshot_base64', 'base64', 'data']) {
    const val = pickFirstString(nested, [key]) || pickFirstString(root, [key]);
    if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(val)) {
      return { base64DataUrl: val };
    }
    if (val.length > 100 && /^[A-Za-z0-9+/=]+$/.test(val)) {
      return { base64DataUrl: `data:image/png;base64,${val}` };
    }
  }
  for (const key of ['url', 'screenshot_url', 'screenshotUrl', 'image_url', 'imageUrl', 'screenshot', 'image']) {
    const val = pickFirstString(nested, [key]) || pickFirstString(root, [key]);
    if (/^https?:\/\//i.test(val)) {
      return { imageUrl: val };
    }
  }
  const err =
    pickFirstString(nested, ['error', 'message', 'msg', 'reason']) ||
    pickFirstString(root, ['error', 'message', 'msg', 'reason']);
  return err ? { errorMessage: err } : {};
}

export function redactSensitiveText(input: string): string {
  return input
    .replace(/([?&](?:api_key|user_token|password|token)=)[^&\s"']+/gi, '$1[REDACTED]')
    .replace(/("(?:api_key|apiKey|user_token|password|portal_password|customPhoto|dob)"\s*:\s*")[^"]*(")/gi, '$1[REDACTED]$2');
}

export function getServicePriceSnapshot(
  serviceType: ServiceType,
  settings: PortalSettings
): { customerPrice: number; providerRate: number } {
  if (serviceType === 'LL_EXAM') {
    return {
      customerPrice: roundCurrency(settings.llExamPrice),
      providerRate: roundCurrency(settings.llExamProviderRate),
    };
  }
  return {
    customerPrice: roundCurrency(settings.passwordResetPrice),
    providerRate: roundCurrency(settings.passwordResetProviderRate),
  };
}

export function applyAtomicWalletEntry(params: {
  currentBalance: number;
  existingTransactions: WalletTransactionRecord[];
  userId: number;
  txnType: WalletTxnType;
  direction: 'CREDIT' | 'DEBIT';
  amount: number;
  idempotencyKey: string;
  description: string;
  referenceType: string | null;
  referenceId: string | null;
  nowIso: string;
  nextId: number;
  txnRef: string;
}): { newBalance: number; transaction: WalletTransactionRecord; deduplicated: boolean } {
  const cleanAmount = roundCurrency(params.amount);
  if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
    throw new Error('Transaction amount must be positive.');
  }

  const existing = params.existingTransactions.find(
    (t) => t.idempotencyKey === params.idempotencyKey
  );
  if (existing) {
    return {
      newBalance: params.currentBalance,
      transaction: existing,
      deduplicated: true,
    };
  }

  const before = roundCurrency(params.currentBalance);
  if (params.direction === 'DEBIT' && before < cleanAmount) {
    throw new Error('Insufficient wallet balance.');
  }

  const after =
    params.direction === 'CREDIT'
      ? roundCurrency(before + cleanAmount)
      : roundCurrency(before - cleanAmount);

  if (after < 0) {
    throw new Error('Negative wallet balance prevented.');
  }

  const transaction: WalletTransactionRecord = {
    id: params.nextId,
    userId: params.userId,
    txnRef: params.txnRef,
    idempotencyKey: params.idempotencyKey,
    txnType: params.txnType,
    direction: params.direction,
    amount: cleanAmount,
    balanceBefore: before,
    balanceAfter: after,
    status: 'COMPLETED',
    referenceType: params.referenceType,
    referenceId: params.referenceId,
    description: params.description,
    createdAt: params.nowIso,
  };

  return {
    newBalance: after,
    transaction,
    deduplicated: false,
  };
}

export function isRefundEligible(app: ApplicationRecord): boolean {
  return app.status === 'FAILED' && app.refundStatus !== 'REFUNDED';
}
