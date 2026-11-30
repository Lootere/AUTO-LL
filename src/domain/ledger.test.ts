import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAtomicWalletEntry,
  extractProviderOrderId,
  extractScreenshotFromJson,
  getServicePriceSnapshot,
  isRefundEligible,
  isValidApplicationNumber,
  isValidDobDdMmYyyy,
  isValidIndianMobile,
  normalizeDobInput,
  normalizeLlApiBaseUrl,
  normalizeProviderStatus,
  parseProviderStatusResponse,
  redactSensitiveText,
} from './ledger';
import type { ApplicationRecord, PortalSettings } from './types';

const baseSettings: PortalSettings = {
  siteName: 'LL Exam Portal',
  llExamPrice: 100,
  llExamProviderRate: 80,
  llExamEnabled: true,
  passwordResetPrice: 10,
  passwordResetProviderRate: 5,
  passwordResetEnabled: false,
  passwordResetVerifiedWithProvider: false,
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

test('validates Indian mobile numbers, DOBs, and application numbers strictly', () => {
  assert.equal(isValidIndianMobile('9876543210'), true);
  assert.equal(isValidIndianMobile('1234567890'), false);
  assert.equal(isValidIndianMobile('98765'), false);

  assert.equal(normalizeDobInput('05/04/2002'), '05-04-2002');
  assert.equal(normalizeDobInput('5-4-2002'), '05-04-2002');
  assert.equal(isValidDobDdMmYyyy(normalizeDobInput('5/4/2002')), true);

  assert.equal(normalizeLlApiBaseUrl('https://csc1.top/api/ll_submit.php'), 'https://csc1.top/api');
  assert.equal(normalizeLlApiBaseUrl('https://csc1.top/api/'), 'https://csc1.top/api');

  assert.equal(isValidDobDdMmYyyy('15-08-1998'), true);
  assert.equal(isValidDobDdMmYyyy('31-02-1998'), false);
  assert.equal(isValidDobDdMmYyyy('1998-08-15'), false);

  assert.equal(isValidApplicationNumber('DL2026-88412'), true);
  assert.equal(isValidApplicationNumber('AB'), false);
});

test('normalizes provider statuses into internal status machine', () => {
  assert.equal(normalizeProviderStatus('completed'), 'SUCCESS');
  assert.equal(normalizeProviderStatus('PASS'), 'SUCCESS');
  assert.equal(normalizeProviderStatus('REJECTED'), 'FAILED');
  assert.equal(normalizeProviderStatus('REJECTED (AUTO REFUNDED)'), 'FAILED');
  assert.equal(normalizeProviderStatus('manual_review'), 'PENDING_REVIEW');
  assert.equal(normalizeProviderStatus('queued'), 'PENDING');
  assert.equal(normalizeProviderStatus('in_progress'), 'PENDING');
});

test('parses CSC1.TOP flat, nested, rejected, and unknown responses without false positives', () => {
  assert.equal(extractProviderOrderId({ order_id: '5274248' }), '5274248');
  assert.equal(extractProviderOrderId({ data: { order_id: 99812 } }), '99812');
  assert.equal(extractProviderOrderId({ success: true, id: 445566 }), '445566');

  // Direct REJECTED with CAPTCHA reason
  const rejectedFlat = parseProviderStatusResponse({
    status: 'REJECTED',
    reason: 'PLEASE ENTER A VALID CAPTCHA',
  });
  assert.equal(rejectedFlat.recognized, true);
  assert.equal(rejectedFlat.normalizedStatus, 'FAILED');
  assert.equal(rejectedFlat.reason, 'PLEASE ENTER A VALID CAPTCHA');

  // Envelope status: "success" with nested data.status: "REJECTED"
  const nestedRejected = parseProviderStatusResponse({
    status: 'success',
    data: {
      order_status: 'REJECTED',
      remark: 'PLEASE ENTER A VALID CAPTCHA',
    },
  });
  assert.equal(nestedRejected.recognized, true);
  assert.equal(nestedRejected.normalizedStatus, 'FAILED');
  assert.equal(nestedRejected.reason, 'PLEASE ENTER A VALID CAPTCHA');

  // Completed exam response with result, score, message, and secret stripping
  const completedExam = parseProviderStatusResponse({
    status: 'completed',
    result: 'PASS',
    score: '14/15',
    message: 'LL Exam Cleared Successfully',
    api_key: 'SHOULD_NOT_LEAK',
    password: 'SECRET',
  });
  assert.equal(completedExam.recognized, true);
  assert.equal(completedExam.normalizedStatus, 'SUCCESS');
  assert.match(completedExam.resultSummary, /PASS/);
  assert.match(completedExam.resultSummary, /14\/15/);
  assert.equal(completedExam.resultFields.result, 'PASS');
  assert.equal(completedExam.resultFields.score, '14/15');
  assert.equal(completedExam.resultFields.api_key, undefined);
  assert.equal(completedExam.resultFields.password, undefined);

  // API envelope "ok" with nested data.result string
  const envelopeOkResult = parseProviderStatusResponse({
    status: 'ok',
    data: {
      order_id: '778899',
      result: 'PASS',
      marks: '13/15',
    },
  });
  assert.equal(envelopeOkResult.recognized, true);
  assert.equal(envelopeOkResult.normalizedStatus, 'SUCCESS');
  assert.equal(envelopeOkResult.resultFields.marks, '13/15');

  // API auth/lookup error does NOT mark customer order FAILED
  const lookupErr = parseProviderStatusResponse({
    status: 'error',
    message: 'Order not found',
  });
  assert.equal(lookupErr.recognized, false);
  assert.equal(lookupErr.normalizedStatus, null);
  assert.equal(lookupErr.isLookupOrAuthError, true);

  // Unknown empty response does NOT mark order FAILED
  const unknownEmpty = parseProviderStatusResponse({});
  assert.equal(unknownEmpty.recognized, false);
  assert.equal(unknownEmpty.normalizedStatus, null);
});

test('extracts screenshot base64, URL, or error from JSON screenshot responses', () => {
  assert.deepEqual(
    extractScreenshotFromJson({ status: 'success', image: 'data:image/png;base64,AAAA' }),
    { base64DataUrl: 'data:image/png;base64,AAAA' }
  );
  assert.deepEqual(
    extractScreenshotFromJson({ data: { screenshot_url: 'https://csc1.top/uploads/123.png' } }),
    { imageUrl: 'https://csc1.top/uploads/123.png' }
  );
  assert.deepEqual(
    extractScreenshotFromJson({ status: 'error', message: 'Screenshot not generated yet' }),
    { errorMessage: 'Screenshot not generated yet' }
  );
});

test('redacts API keys and sensitive fields from debug logs', () => {
  const cleanUrl = redactSensitiveText('https://csc1.top/api/ll_status.php?api_key=SECRET123&order_id=99');
  assert.equal(cleanUrl, 'https://csc1.top/api/ll_status.php?api_key=[REDACTED]&order_id=99');
  const cleanJson = redactSensitiveText('{"api_key":"SECRET","password":"pass","status":"REJECTED"}');
  assert.match(cleanJson, /"api_key":"\[REDACTED\]"/);
  assert.match(cleanJson, /"password":"\[REDACTED\]"/);
  assert.match(cleanJson, /"status":"REJECTED"/);
});

test('wallet atomic debit prevents negative balances and enforces idempotency', () => {
  assert.throws(() => {
    applyAtomicWalletEntry({
      currentBalance: 50,
      existingTransactions: [],
      userId: 1,
      txnType: 'SERVICE_DEBIT',
      direction: 'DEBIT',
      amount: 100,
      idempotencyKey: 'order-1',
      description: 'LL Exam',
      referenceType: 'APPLICATION',
      referenceId: 'LL001',
      nowIso: '2026-11-24T10:00:00Z',
      nextId: 1,
      txnRef: 'WTX001',
    });
  }, /Insufficient wallet balance/);

  const first = applyAtomicWalletEntry({
    currentBalance: 250,
    existingTransactions: [],
    userId: 1,
    txnType: 'SERVICE_DEBIT',
    direction: 'DEBIT',
    amount: 100,
    idempotencyKey: 'order-2',
    description: 'LL Exam',
    referenceType: 'APPLICATION',
    referenceId: 'LL002',
    nowIso: '2026-11-24T10:00:00Z',
    nextId: 1,
    txnRef: 'WTX002',
  });
  assert.equal(first.newBalance, 150);
  assert.equal(first.deduplicated, false);

  const duplicate = applyAtomicWalletEntry({
    currentBalance: first.newBalance,
    existingTransactions: [first.transaction],
    userId: 1,
    txnType: 'SERVICE_DEBIT',
    direction: 'DEBIT',
    amount: 100,
    idempotencyKey: 'order-2',
    description: 'LL Exam',
    referenceType: 'APPLICATION',
    referenceId: 'LL002',
    nowIso: '2026-11-24T10:01:00Z',
    nextId: 2,
    txnRef: 'WTX003',
  });
  assert.equal(duplicate.deduplicated, true);
  assert.equal(duplicate.newBalance, 150);
});

test('price snapshot preserves historical order price when admin changes service pricing', () => {
  const before = getServicePriceSnapshot('LL_EXAM', baseSettings);
  assert.equal(before.customerPrice, 100);

  const updatedSettings: PortalSettings = { ...baseSettings, llExamPrice: 150 };
  const after = getServicePriceSnapshot('LL_EXAM', updatedSettings);
  assert.equal(after.customerPrice, 150);
  assert.equal(before.customerPrice, 100);
});

test('auto-refund eligibility only triggers once on confirmed FAILED applications', () => {
  const baseApp: ApplicationRecord = {
    id: 1,
    userId: 1,
    internalOrderId: 'LL100',
    providerOrderId: 'PROV100',
    serviceType: 'LL_EXAM',
    providerOperation: 'exam',
    applicationNumber: 'UP142026001',
    customerPriceSnapshot: 100,
    providerRateSnapshot: 80,
    status: 'PENDING',
    providerRawStatus: 'PENDING',
    failureReason: null,
    refundStatus: 'NONE',
    refundTxnId: null,
    providerRefundReconciled: 'N/A',
    screenshotAvailable: false,
    sensitivePurgedAt: null,
    lastSyncedAt: null,
    completedAt: null,
    createdAt: '2026-11-24T10:00:00Z',
  };

  assert.equal(isRefundEligible(baseApp), false);
  assert.equal(isRefundEligible({ ...baseApp, status: 'PENDING_REVIEW' }), false);
  assert.equal(isRefundEligible({ ...baseApp, status: 'SUCCESS' }), false);
  assert.equal(isRefundEligible({ ...baseApp, status: 'FAILED' }), true);
  assert.equal(isRefundEligible({ ...baseApp, status: 'FAILED', refundStatus: 'REFUNDED' }), false);
});
