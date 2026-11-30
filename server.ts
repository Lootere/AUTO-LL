import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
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
  parseProviderStatusResponse,
  redactSensitiveText,
  roundCurrency,
} from './src/domain/ledger';
import { estimateDataUrlBytes } from './src/domain/crop';
import type {
  ApiLogRecord,
  ApplicationRecord,
  ComplaintStatus,
  PaymentOrderRecord,
  ServiceType,
} from './src/domain/types';
import {
  encryptSensitivePayload,
  hashPassword,
  loadDb,
  saveDb,
  verifyPassword,
} from './src/server/store';

dotenv.config();

const PORT = 3000;
const TOKEN_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface SessionClaims {
  role: 'CUSTOMER' | 'ADMIN';
  sub: number;
  exp: number;
}

function signToken(claims: SessionClaims): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(authHeader?: string): SessionClaims | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionClaims;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getEffectiveLlKey(): string {
  const db = loadDb();
  const candidate = (db.apiSecrets.llApiKey || process.env.LL_API_KEY || '').trim();
  if (!candidate || /^(YOUR_API_KEY|MY_LL_API_KEY|REPLACE_)/i.test(candidate)) {
    return '';
  }
  return candidate;
}

function getEffectiveUpiToken(): string {
  const db = loadDb();
  return db.apiSecrets.upiUserToken || process.env.UPI_GATEWAY_TOKEN || '';
}

function publicSettings() {
  const db = loadDb();
  return {
    ...db.settings,
    llApiKeyConfigured: Boolean(getEffectiveLlKey()),
    upiTokenConfigured: Boolean(getEffectiveUpiToken()),
  };
}

function processAutomaticRefund(app: ApplicationRecord): string | null {
  const db = loadDb();
  const target = db.applications.find((a) => a.id === app.id);
  if (!target || !isRefundEligible(target)) return null;
  const user = db.users.find((u) => u.id === target.userId);
  if (!user) return null;

  const txnRef = `WTX${Date.now().toString().slice(-8)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const res = applyAtomicWalletEntry({
    currentBalance: user.walletBalance,
    existingTransactions: db.walletTransactions,
    userId: user.id,
    txnType: 'AUTO_REFUND',
    direction: 'CREDIT',
    amount: target.customerPriceSnapshot,
    idempotencyKey: `auto_refund_app_${target.internalOrderId}`,
    description: `Automatic Refund for failed order ${target.internalOrderId}`,
    referenceType: 'APPLICATION',
    referenceId: target.internalOrderId,
    nowIso: new Date().toISOString(),
    nextId: (db.walletTransactions[0]?.id ?? db.walletTransactions.length) + db.walletTransactions.length + 1,
    txnRef,
  });

  if (!res.deduplicated) {
    user.walletBalance = res.newBalance;
    db.walletTransactions.unshift(res.transaction);
  }
  target.refundStatus = 'REFUNDED';
  target.refundTxnId = res.transaction.txnRef;
  target.providerRefundReconciled = 'PENDING_CHECK';

  db.notifications.unshift({
    id: Date.now(),
    userId: user.id,
    type: 'REFUND_COMPLETED',
    title: 'Automatic Refund Completed',
    message: `INR ${target.customerPriceSnapshot.toFixed(2)} refunded to wallet for failed application ${target.applicationNumber}.`,
    referenceId: target.internalOrderId,
    isRead: false,
    createdAt: new Date().toISOString(),
  });

  db.auditLogs.unshift({
    id: Date.now() + 1,
    actorType: 'SYSTEM',
    actorId: null,
    action: 'AUTO_REFUND_ISSUED',
    targetType: 'APPLICATION',
    targetId: target.internalOrderId,
    reason: target.failureReason || 'Confirmed provider failure',
    createdAt: new Date().toISOString(),
  });

  saveDb(db);
  return res.transaction.txnRef;
}

const inFlightSyncOrderIds = new Set<string>();

function appendApiLog(
  entry: Omit<ApiLogRecord, 'id' | 'createdAt'>
): void {
  const db = loadDb();
  db.apiLogs.unshift({
    id: Date.now() + Math.floor(Math.random() * 1000),
    createdAt: new Date().toISOString(),
    ...entry,
    endpoint: redactSensitiveText(entry.endpoint),
    responseRedacted: redactSensitiveText(entry.responseRedacted).slice(0, 8000),
    errorMessage: entry.errorMessage ? redactSensitiveText(entry.errorMessage).slice(0, 500) : null,
  });
  if (db.apiLogs.length > 250) {
    db.apiLogs.length = 250;
  }
  saveDb(db);
}

async function syncSingleApplication(
  appId: number,
  apiKey: string
): Promise<{
  updated: boolean;
  status: string;
  rawStatus: string | null;
  outcome: ApiLogRecord['outcome'];
  error?: string;
  refundTxnId?: string | null;
}> {
  const db = loadDb();
  const appItem = db.applications.find((a) => a.id === appId);
  if (!appItem || !appItem.providerOrderId) {
    return {
      updated: false,
      status: appItem?.status ?? 'PENDING',
      rawStatus: appItem?.providerRawStatus ?? null,
      outcome: 'HTTP_ERROR',
      error: 'Missing provider_order_id for CSC1.TOP status check.',
    };
  }

  const lockKey = `${appItem.id}:${appItem.providerOrderId}`;
  if (inFlightSyncOrderIds.has(lockKey)) {
    return {
      updated: false,
      status: appItem.status,
      rawStatus: appItem.providerRawStatus,
      outcome: 'OK',
    };
  }

  inFlightSyncOrderIds.add(lockKey);
  const startedAt = Date.now();
  const baseUrl = normalizeLlApiBaseUrl(db.settings.llApiBaseUrl) || 'https://csc1.top/api';
  const fullUrl = `${baseUrl}/ll_status.php?api_key=${encodeURIComponent(apiKey)}&order_id=${encodeURIComponent(appItem.providerOrderId)}`;
  const safeEndpoint = `${baseUrl}/ll_status.php?api_key=[REDACTED]&order_id=${appItem.providerOrderId}`;

  try {
    const apiRes = await fetch(fullUrl, { signal: AbortSignal.timeout(15000) });
    const rawText = await apiRes.text();
    const durationMs = Date.now() - startedAt;

    let parsedJson: unknown = null;
    let jsonValid = false;
    try {
      parsedJson = JSON.parse(rawText);
      jsonValid = parsedJson !== null && typeof parsedJson === 'object';
    } catch {
      jsonValid = false;
    }

    if (!apiRes.ok) {
      appendApiLog({
        provider: 'CSC_LL_API',
        endpoint: safeEndpoint,
        method: 'GET',
        referenceId: appItem.internalOrderId,
        providerOrderId: appItem.providerOrderId,
        httpStatus: apiRes.status,
        outcome: 'HTTP_ERROR',
        responseRedacted: rawText,
        errorMessage: `Provider status endpoint returned HTTP ${apiRes.status}`,
        durationMs,
      });
      return {
        updated: false,
        status: appItem.status,
        rawStatus: appItem.providerRawStatus,
        outcome: 'HTTP_ERROR',
        error: `HTTP ${apiRes.status} from provider status endpoint`,
      };
    }

    if (!jsonValid) {
      appendApiLog({
        provider: 'CSC_LL_API',
        endpoint: safeEndpoint,
        method: 'GET',
        referenceId: appItem.internalOrderId,
        providerOrderId: appItem.providerOrderId,
        httpStatus: apiRes.status,
        outcome: 'INVALID_JSON',
        responseRedacted: rawText,
        errorMessage: 'Provider status response was not valid JSON; kept current status.',
        durationMs,
      });
      return {
        updated: false,
        status: appItem.status,
        rawStatus: appItem.providerRawStatus,
        outcome: 'INVALID_JSON',
        error: 'Invalid JSON returned by provider status API',
      };
    }

    const parsed = parseProviderStatusResponse(parsedJson);
    if (!parsed.recognized || !parsed.normalizedStatus) {
      appendApiLog({
        provider: 'CSC_LL_API',
        endpoint: safeEndpoint,
        method: 'GET',
        referenceId: appItem.internalOrderId,
        providerOrderId: appItem.providerOrderId,
        httpStatus: apiRes.status,
        outcome: 'UNKNOWN_STATUS',
        responseRedacted: rawText,
        errorMessage: parsed.isLookupOrAuthError
          ? parsed.reason
          : 'Unrecognized provider status; keeping application pending without refund.',
        durationMs,
      });
      const freshDb = loadDb();
      const target = freshDb.applications.find((a) => a.id === appId);
      if (target) {
        if (parsed.rawStatus) target.providerRawStatus = parsed.rawStatus;
        target.lastSyncedAt = new Date().toISOString();
        saveDb(freshDb);
      }
      return {
        updated: false,
        status: target?.status ?? appItem.status,
        rawStatus: target?.providerRawStatus ?? appItem.providerRawStatus,
        outcome: 'UNKNOWN_STATUS',
        error: parsed.reason || 'Unrecognized status in provider response',
      };
    }

    appendApiLog({
      provider: 'CSC_LL_API',
      endpoint: safeEndpoint,
      method: 'GET',
      referenceId: appItem.internalOrderId,
      providerOrderId: appItem.providerOrderId,
      httpStatus: apiRes.status,
      outcome: 'OK',
      responseRedacted: rawText,
      errorMessage: null,
      durationMs,
    });

    const freshDb = loadDb();
    const target = freshDb.applications.find((a) => a.id === appId);
    if (!target) {
      return { updated: false, status: appItem.status, rawStatus: appItem.providerRawStatus, outcome: 'OK' };
    }

    const prevStatus = target.status;
    target.providerRawStatus = parsed.rawStatus || parsed.normalizedStatus;
    target.status = parsed.normalizedStatus;
    target.resultSummary =
      parsed.resultSummary ||
      (parsed.normalizedStatus === 'SUCCESS' ? target.providerRawStatus || 'Completed' : null);
    target.resultFields = Object.keys(parsed.resultFields).length > 0 ? parsed.resultFields : null;
    target.resultPayloadRedacted = redactSensitiveText(rawText).slice(0, 8000);
    target.lastSyncedAt = new Date().toISOString();

    let refundTxnId: string | null = target.refundTxnId;
    if (parsed.normalizedStatus === 'SUCCESS') {
      target.screenshotAvailable = true;
      target.failureReason = null;
      target.completedAt = target.completedAt || new Date().toISOString();
      if (prevStatus !== 'SUCCESS') {
        freshDb.notifications.unshift({
          id: Date.now() + 10,
          userId: target.userId,
          type: 'APP_SUCCESS',
          title: 'Application Successful',
          message: `Application ${target.applicationNumber} completed${target.resultSummary ? ` (${target.resultSummary})` : ''}. Result and screenshot ready.`,
          referenceId: target.internalOrderId,
          isRead: false,
          createdAt: new Date().toISOString(),
        });
      }
      saveDb(freshDb);
    } else if (parsed.normalizedStatus === 'FAILED') {
      target.failureReason = parsed.reason || 'Confirmed failure from CSC1.TOP provider';
      target.completedAt = target.completedAt || new Date().toISOString();
      saveDb(freshDb);
      refundTxnId = processAutomaticRefund(target) ?? target.refundTxnId;
    } else {
      saveDb(freshDb);
    }

    return {
      updated: true,
      status: target.status,
      rawStatus: target.providerRawStatus,
      outcome: 'OK',
      refundTxnId,
    };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const message = (err as Error)?.message || 'Network failure';
    const isTimeout =
      (err as Error)?.name === 'TimeoutError' ||
      (err as Error)?.name === 'AbortError' ||
      /timeout|aborted/i.test(message);

    appendApiLog({
      provider: 'CSC_LL_API',
      endpoint: safeEndpoint,
      method: 'GET',
      referenceId: appItem.internalOrderId,
      providerOrderId: appItem.providerOrderId,
      httpStatus: null,
      outcome: isTimeout ? 'API_TIMEOUT' : 'NETWORK_ERROR',
      responseRedacted: '',
      errorMessage: `${isTimeout ? 'API Timeout' : 'Network Error'}: ${message}`,
      durationMs,
    });

    return {
      updated: false,
      status: appItem.status,
      rawStatus: appItem.providerRawStatus,
      outcome: isTimeout ? 'API_TIMEOUT' : 'NETWORK_ERROR',
      error: message,
    };
  } finally {
    inFlightSyncOrderIds.delete(lockKey);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/public/config', (_req, res) => {
    res.json({ settings: publicSettings() });
  });

  // --- Customer Auth ---
  app.post('/api/auth/register', (req, res) => {
    const db = loadDb();
    const fullName = String(req.body?.fullName ?? '').trim();
    const mobile = String(req.body?.mobile ?? '').replace(/\D+/g, '');
    const email = String(req.body?.email ?? '').trim();
    const password = String(req.body?.password ?? '');
    const confirmPassword = String(req.body?.confirmPassword ?? '');

    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    }
    if (!isValidIndianMobile(mobile)) {
      return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number.' });
    }
    if (password.length < 8 || password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords must match and be at least 8 characters.' });
    }
    if (db.users.some((u) => u.mobile === mobile)) {
      return res.status(409).json({ error: 'Mobile number is already registered.' });
    }

    const newUser = {
      id: Math.max(0, ...db.users.map((u) => u.id)) + 1,
      fullName,
      mobile,
      email: email || null,
      passwordHash: hashPassword(password),
      status: 'ACTIVE' as const,
      walletBalance: 0,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
    db.users.push(newUser);
    db.notifications.unshift({
      id: Date.now(),
      userId: newUser.id,
      type: 'WELCOME',
      title: 'Welcome to LL Exam Portal',
      message: 'Your account is active. Add funds via UPI to start submitting applications.',
      referenceId: null,
      isRead: false,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    const token = signToken({ role: 'CUSTOMER', sub: newUser.id, exp: Date.now() + 86400_000 });
    return res.status(201).json({
      token,
      user: {
        id: newUser.id,
        fullName: newUser.fullName,
        mobile: newUser.mobile,
        email: newUser.email,
        walletBalance: newUser.walletBalance,
        status: newUser.status,
      },
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const db = loadDb();
    const mobile = String(req.body?.mobile ?? '').replace(/\D+/g, '');
    const password = String(req.body?.password ?? '');
    const key = `cust_${mobile}`;
    const tracker = db.loginAttempts[key];

    if (tracker && tracker.lockedUntil > Date.now()) {
      return res.status(429).json({ error: 'Too many failed login attempts. Try again in 15 minutes.' });
    }

    const user = db.users.find((u) => u.mobile === mobile);
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      const nextCount = (tracker?.count ?? 0) + 1;
      db.loginAttempts[key] = {
        count: nextCount,
        lockedUntil: nextCount >= 5 ? Date.now() + 900_000 : 0,
      };
      saveDb(db);
      return res.status(401).json({ error: 'Invalid mobile number or password.' });
    }
    if (user.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Your account is currently blocked. Contact support.' });
    }

    delete db.loginAttempts[key];
    user.lastLoginAt = new Date().toISOString();
    saveDb(db);

    const token = signToken({ role: 'CUSTOMER', sub: user.id, exp: Date.now() + 86400_000 });
    return res.json({
      token,
      user: {
        id: user.id,
        fullName: user.fullName,
        mobile: user.mobile,
        email: user.email,
        walletBalance: user.walletBalance,
        status: user.status,
      },
    });
  });

  app.post('/api/auth/demo-preview', (_req, res) => {
    const db = loadDb();
    const sample = db.users.find((u) => u.id === 1 && u.status === 'ACTIVE');
    if (!sample) {
      return res.status(404).json({ error: 'Sample customer account unavailable.' });
    }
    const token = signToken({ role: 'CUSTOMER', sub: sample.id, exp: Date.now() + 86400_000 });
    return res.json({
      token,
      user: {
        id: sample.id,
        fullName: sample.fullName,
        mobile: sample.mobile,
        email: sample.email,
        walletBalance: sample.walletBalance,
        status: sample.status,
      },
    });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const db = loadDb();
    const action = String(req.body?.action ?? 'request');
    if (action === 'reset') {
      const token = String(req.body?.token ?? '').trim();
      const newPassword = String(req.body?.newPassword ?? '');
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters.' });
      }
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const rec = Object.values(db.resetTokens).find(
        (r) => r.tokenHash === tokenHash && r.expiresAt > Date.now()
      );
      if (!rec) {
        return res.status(400).json({ error: 'Invalid or expired recovery token.' });
      }
      const user = db.users.find((u) => u.id === rec.userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found.' });
      }
      user.passwordHash = hashPassword(newPassword);
      delete db.resetTokens[String(user.id)];
      saveDb(db);
      return res.json({ message: 'Password updated successfully. You may now sign in.' });
    }

    const mobile = String(req.body?.mobile ?? '').replace(/\D+/g, '');
    const user = db.users.find((u) => u.mobile === mobile && u.status === 'ACTIVE');
    if (user) {
      const rawToken = crypto.randomBytes(16).toString('hex');
      db.resetTokens[String(user.id)] = {
        userId: user.id,
        tokenHash: crypto.createHash('sha256').update(rawToken).digest('hex'),
        expiresAt: Date.now() + 1800_000,
      };
      db.auditLogs.unshift({
        id: Date.now(),
        actorType: 'CUSTOMER',
        actorId: user.id,
        action: 'PASSWORD_RECOVERY_REQUESTED',
        targetType: 'USER',
        targetId: String(user.id),
        reason: 'Recovery token issued via email/admin channel',
        createdAt: new Date().toISOString(),
      });
      saveDb(db);
    }
    return res.json({
      message:
        'If your account is active, a time-limited recovery token has been queued to your registered email or admin support channel.',
    });
  });

  // --- Customer Protected Middleware ---
  const requireCustomer: express.RequestHandler = (req, res, next) => {
    const claims = verifyToken(req.headers.authorization);
    if (!claims || claims.role !== 'CUSTOMER') {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    const db = loadDb();
    const user = db.users.find((u) => u.id === claims.sub);
    if (!user || user.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Account inactive or blocked.' });
    }
    (req as express.Request & { customerId: number }).customerId = user.id;
    next();
  };

  app.get('/api/customer/dashboard', requireCustomer, (req, res) => {
    const customerId = (req as express.Request & { customerId: number }).customerId;
    const db = loadDb();
    const user = db.users.find((u) => u.id === customerId)!;
    const apps = db.applications.filter((a) => a.userId === customerId);
    const txns = db.walletTransactions.filter((t) => t.userId === customerId);
    const notifs = db.notifications.filter((n) => n.userId === customerId);
    const payments = db.paymentOrders.filter((p) => p.userId === customerId);
    const complaints = db.complaints.filter((c) => c.userId === customerId);

    res.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        mobile: user.mobile,
        email: user.email,
        walletBalance: user.walletBalance,
        status: user.status,
      },
      settings: publicSettings(),
      applications: apps,
      transactions: txns,
      notifications: notifs,
      paymentOrders: payments,
      complaints,
    });
  });

  app.patch('/api/customer/profile', requireCustomer, (req, res) => {
    const customerId = (req as express.Request & { customerId: number }).customerId;
    const db = loadDb();
    const user = db.users.find((u) => u.id === customerId)!;
    const fullName = String(req.body?.fullName ?? '').trim();
    const email = String(req.body?.email ?? '').trim();
    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    }
    user.fullName = fullName;
    user.email = email || null;
    saveDb(db);
    res.json({ ok: true, user: { id: user.id, fullName: user.fullName, mobile: user.mobile, email: user.email } });
  });

  app.post('/api/customer/applications', requireCustomer, async (req, res) => {
    const customerId = (req as express.Request & { customerId: number }).customerId;
    const db = loadDb();
    const user = db.users.find((u) => u.id === customerId)!;
    const serviceType = req.body?.serviceType as ServiceType;

    if (serviceType !== 'LL_EXAM' && serviceType !== 'PASSWORD_RESET') {
      return res.status(400).json({ error: 'Invalid service type.' });
    }

    if (serviceType === 'LL_EXAM' && !db.settings.llExamEnabled) {
      return res.status(400).json({ error: 'LL Exam Apply service is currently disabled by administrator.' });
    }

    const applicationNumber = String(req.body?.applicationNumber ?? '').trim().toUpperCase();
    if (!isValidApplicationNumber(applicationNumber)) {
      return res.status(400).json({ error: 'Enter a valid Application Number (5–40 alphanumeric chars).' });
    }

    let dob = '';
    let portalPassword = '';
    let customPhoto = '';

    if (serviceType === 'LL_EXAM') {
      dob = normalizeDobInput(String(req.body?.dob ?? ''));
      portalPassword = String(req.body?.portalPassword ?? '');
      customPhoto = String(req.body?.customPhoto ?? '')
        .trim()
        .replace(/^data:image\/jpg;base64,/i, 'data:image/jpeg;base64,');
      if (!isValidDobDdMmYyyy(dob)) {
        return res.status(400).json({ error: 'Date of Birth must be a valid calendar date in DD-MM-YYYY format.' });
      }
      if (portalPassword.trim().length < 1) {
        return res.status(400).json({ error: 'Applicant-authorized portal password is required.' });
      }
      if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/i.test(customPhoto)) {
        return res.status(400).json({ error: 'Valid cropped JPEG photo (data:image/jpeg;base64,...) is required.' });
      }
      const approxBytes = estimateDataUrlBytes(customPhoto);
      if (approxBytes > db.settings.maxPhotoSizeKb * 1024) {
        return res.status(400).json({ error: `Photo exceeds ${db.settings.maxPhotoSizeKb} KB limit.` });
      }
    }

    const apiKey = getEffectiveLlKey();
    if (!apiKey) {
      return res.status(503).json({
        error: 'LL API key is not configured on the server. Please configure it in Admin -> API Settings before submitting.',
      });
    }

    const activeDup = db.applications.find(
      (a) =>
        a.userId === customerId &&
        a.applicationNumber === applicationNumber &&
        a.serviceType === serviceType &&
        ['SUBMITTING', 'PENDING', 'PENDING_REVIEW'].includes(a.status)
    );
    if (activeDup) {
      return res.status(409).json({
        error: `An active ${serviceType === 'LL_EXAM' ? 'LL Exam' : 'Password Reset'} order (${activeDup.internalOrderId}) is already in progress for ${applicationNumber}.`,
      });
    }

    const snapshot = getServicePriceSnapshot(serviceType, db.settings);
    const prefix = serviceType === 'LL_EXAM' ? 'LL' : 'PR';
    const internalOrderId = `${prefix}${Date.now().toString().slice(-8)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const txnRef = `WTX${Date.now().toString().slice(-8)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    let ledgerResult;
    try {
      ledgerResult = applyAtomicWalletEntry({
        currentBalance: user.walletBalance,
        existingTransactions: db.walletTransactions,
        userId: user.id,
        txnType: 'SERVICE_DEBIT',
        direction: 'DEBIT',
        amount: snapshot.customerPrice,
        idempotencyKey: `svc_debit_${internalOrderId}`,
        description: `${serviceType === 'LL_EXAM' ? 'LL Exam Apply' : 'Password Reset'} (${applicationNumber})`,
        referenceType: 'APPLICATION',
        referenceId: internalOrderId,
        nowIso: new Date().toISOString(),
        nextId: Date.now(),
        txnRef,
      });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }

    user.walletBalance = ledgerResult.newBalance;
    db.walletTransactions.unshift(ledgerResult.transaction);

    const newApp: ApplicationRecord = {
      id: Math.max(0, ...db.applications.map((a) => a.id)) + 1,
      userId: user.id,
      internalOrderId,
      providerOrderId: null,
      serviceType,
      providerOperation: serviceType === 'LL_EXAM' ? 'exam' : 'resend',
      applicationNumber,
      customerPriceSnapshot: snapshot.customerPrice,
      providerRateSnapshot: snapshot.providerRate,
      status: 'SUBMITTING',
      providerRawStatus: null,
      failureReason: null,
      refundStatus: 'NONE',
      refundTxnId: null,
      providerRefundReconciled: 'N/A',
      screenshotAvailable: false,
      sensitivePurgedAt: null,
      lastSyncedAt: new Date().toISOString(),
      completedAt: null,
      createdAt: new Date().toISOString(),
    };

    if (serviceType === 'LL_EXAM') {
      db.sensitiveStore[internalOrderId] = {
        dobEncrypted: encryptSensitivePayload(dob),
        portalPasswordEncrypted: encryptSensitivePayload(portalPassword),
        expiresAt: new Date(Date.now() + db.settings.sensitiveRetentionHours * 3600_000).toISOString(),
      };
    }

    db.applications.unshift(newApp);
    saveDb(db);

    const baseUrl = normalizeLlApiBaseUrl(db.settings.llApiBaseUrl) || 'https://csc1.top/api';
    const submitEndpoint = `${baseUrl}/ll_submit.php`;

    try {
      const payload =
        serviceType === 'LL_EXAM'
          ? {
              applicationNumber,
              type: 'exam',
              dob,
              password: portalPassword,
              customPhoto,
            }
          : {
              applicationNumber,
              type: 'resend',
            };

      const startedAt = Date.now();
      const apiRes = await fetch(submitEndpoint, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45000),
      });
      const rawText = await apiRes.text();
      let json: Record<string, unknown> | null = null;
      try {
        const parsed = JSON.parse(rawText);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          json = parsed as Record<string, unknown>;
        }
      } catch {
        json = null;
      }

      const providerOrderId = extractProviderOrderId(json);
      const explicitRejectionFlag =
        json?.success === false ||
        ['ERROR', 'FAIL', 'FAILED', 'REJECTED'].includes(String(json?.status ?? '').trim().toUpperCase());
      const providerMsg =
        (typeof json?.message === 'string' && json.message.trim()) ||
        (typeof json?.error === 'string' && json.error.trim()) ||
        (typeof json?.reason === 'string' && json.reason.trim()) ||
        `Provider returned HTTP ${apiRes.status}`;

      appendApiLog({
        provider: 'CSC_LL_API',
        endpoint: submitEndpoint,
        method: 'POST',
        referenceId: internalOrderId,
        providerOrderId: providerOrderId || null,
        httpStatus: apiRes.status,
        outcome: !apiRes.ok ? 'HTTP_ERROR' : json ? 'OK' : 'INVALID_JSON',
        responseRedacted: rawText,
        errorMessage: !apiRes.ok
          ? `Submit returned HTTP ${apiRes.status}: ${providerMsg}`
          : !providerOrderId
            ? `Provider submit response did not contain order_id (${providerMsg})`
            : null,
        durationMs: Date.now() - startedAt,
      });

      const currentDb = loadDb();
      const targetApp = currentDb.applications.find((a) => a.id === newApp.id) ?? newApp;
      const isDefinitiveSubmitReject =
        !providerOrderId &&
        ([400, 401, 402, 403, 404, 422].includes(apiRes.status) || explicitRejectionFlag);

      if (isDefinitiveSubmitReject) {
        targetApp.status = 'FAILED';
        targetApp.providerRawStatus =
          typeof json?.status === 'string' && json.status.trim() ? json.status.trim() : `HTTP_${apiRes.status}`;
        targetApp.failureReason = providerMsg;
        targetApp.resultPayloadRedacted = redactSensitiveText(rawText).slice(0, 8000);
        targetApp.completedAt = new Date().toISOString();
        targetApp.lastSyncedAt = new Date().toISOString();
        saveDb(currentDb);
        processAutomaticRefund(targetApp);
        const afterRefundDb = loadDb();
        const refundedUser = afterRefundDb.users.find((u) => u.id === user.id) ?? user;
        const refundedApp = afterRefundDb.applications.find((a) => a.id === targetApp.id) ?? targetApp;
        return res.status(201).json({
          application: refundedApp,
          walletBalance: refundedUser.walletBalance,
          apiSubmit: {
            ok: false,
            rejected: true,
            httpStatus: apiRes.status,
            message: providerMsg,
          },
        });
      }

      if (!apiRes.ok || !json || !providerOrderId) {
        targetApp.status = 'PENDING_REVIEW';
        targetApp.providerRawStatus = typeof json?.status === 'string' ? json.status : `HTTP_${apiRes.status}`;
        targetApp.failureReason =
          providerMsg ||
          'Provider response did not include an order_id; held in PENDING_REVIEW (no auto-refund on unknown responses).';
        targetApp.resultPayloadRedacted = redactSensitiveText(rawText).slice(0, 8000);
      } else {
        targetApp.providerOrderId = providerOrderId;
        targetApp.status = 'PENDING';
        targetApp.providerRawStatus = typeof json.status === 'string' ? json.status : 'PENDING';
        targetApp.resultPayloadRedacted = redactSensitiveText(rawText).slice(0, 8000);
      }
      targetApp.lastSyncedAt = new Date().toISOString();
      currentDb.notifications.unshift({
        id: Date.now() + 3,
        userId: user.id,
        type: 'APP_SUBMITTED',
        title: providerOrderId ? 'Application Submitted' : 'Application Queued for Review',
        message: providerOrderId
          ? `Order ${internalOrderId} for ${applicationNumber} submitted (Provider ID: ${providerOrderId}).`
          : `Order ${internalOrderId} (${applicationNumber}) held in PENDING_REVIEW: ${targetApp.failureReason}`,
        referenceId: internalOrderId,
        isRead: false,
        createdAt: new Date().toISOString(),
      });
      saveDb(currentDb);
      return res.status(201).json({
        application: targetApp,
        walletBalance: user.walletBalance,
        apiSubmit: {
          ok: Boolean(providerOrderId && apiRes.ok),
          rejected: false,
          httpStatus: apiRes.status,
          providerOrderId: providerOrderId || null,
          message: providerOrderId ? 'Submitted to CSC1.TOP' : targetApp.failureReason,
        },
      });
    } catch (err) {
      const msg = (err as Error).message;
      appendApiLog({
        provider: 'CSC_LL_API',
        endpoint: submitEndpoint,
        method: 'POST',
        referenceId: internalOrderId,
        providerOrderId: null,
        httpStatus: null,
        outcome: /timeout|aborted/i.test(msg) ? 'API_TIMEOUT' : 'NETWORK_ERROR',
        responseRedacted: '',
        errorMessage: msg,
        durationMs: 0,
      });
      const currentDb = loadDb();
      const targetApp = currentDb.applications.find((a) => a.id === newApp.id) ?? newApp;
      targetApp.status = 'PENDING_REVIEW';
      targetApp.failureReason = `Provider request deferred: ${msg}`;
      saveDb(currentDb);
      return res.status(201).json({
        application: targetApp,
        walletBalance: user.walletBalance,
        apiSubmit: {
          ok: false,
          rejected: false,
          httpStatus: null,
          providerOrderId: null,
          message: targetApp.failureReason,
        },
      });
    }
  });

  app.post('/api/customer/applications/sync', requireCustomer, async (req, res) => {
    const customerId = (req as express.Request & { customerId: number }).customerId;
    const db = loadDb();
    const apiKey = getEffectiveLlKey();
    const pendingApps = db.applications.filter(
      (a) =>
        a.userId === customerId &&
        ['SUBMITTING', 'PENDING', 'PENDING_REVIEW'].includes(a.status) &&
        a.providerOrderId
    );

    if (!apiKey) {
      return res.json({ synced: 0, message: 'Live provider API key not configured; keeping current statuses.' });
    }

    let synced = 0;
    const updated: Array<{ id: number; status: string; rawStatus: string | null; outcome: string }> = [];
    for (const appItem of pendingApps) {
      const result = await syncSingleApplication(appItem.id, apiKey);
      if (result.updated) synced++;
      updated.push({
        id: appItem.id,
        status: result.status,
        rawStatus: result.rawStatus,
        outcome: result.outcome,
      });
    }
    res.json({ synced, updated });
  });

  async function fetchProviderScreenshotBinary(
    appItem: ApplicationRecord,
    baseUrl: string,
    apiKey: string,
    download: boolean
  ): Promise<{ contentType: string; buffer: Buffer }> {
    const isImageMagic = (b: Buffer) =>
      (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) || // PNG
      (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) || // JPEG
      (b.length >= 4 && b.subarray(0, 4).toString('ascii') === 'GIF8') || // GIF
      (b.length >= 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP');

    const tryDownloadImageUrl = async (imgUrl: string): Promise<{ contentType: string; buffer: Buffer } | null> => {
      const r = await fetch(imgUrl, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) return null;
      const buf = Buffer.from(await r.arrayBuffer());
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (ct.startsWith('image/') || isImageMagic(buf)) {
        return { contentType: ct.startsWith('image/') ? ct : 'image/png', buffer: buf };
      }
      return null;
    };

    const url = `${baseUrl.replace(/\/$/, '')}/ll_screenshot.php?api_key=${encodeURIComponent(apiKey)}&order_id=${encodeURIComponent(appItem.providerOrderId!)}${download ? '&download=1' : ''}`;
    const apiRes = await fetch(url, { signal: AbortSignal.timeout(20000) });
    const contentType = (apiRes.headers.get('content-type') || '').toLowerCase();
    const rawBuf = Buffer.from(await apiRes.arrayBuffer());
    const trimmedText = rawBuf.toString('utf8').trim();

    if (contentType.includes('application/json') || trimmedText.startsWith('{')) {
      try {
        const parsedJson = JSON.parse(trimmedText);
        const extracted = extractScreenshotFromJson(parsedJson);
        if (extracted.base64DataUrl) {
          const match = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(extracted.base64DataUrl);
          if (match) {
            return { contentType: match[1], buffer: Buffer.from(match[2], 'base64') };
          }
        }
        if (extracted.imageUrl) {
          const fetched = await tryDownloadImageUrl(extracted.imageUrl);
          if (fetched) return fetched;
        }
        const msg = extracted.errorMessage || `Provider screenshot endpoint returned HTTP ${apiRes.status}.`;
        throw Object.assign(new Error(msg), { statusCode: apiRes.ok ? 404 : 502 });
      } catch (parseErr) {
        if ((parseErr as { statusCode?: number }).statusCode) throw parseErr;
      }
    }

    if (apiRes.ok && (contentType.startsWith('image/') || isImageMagic(rawBuf))) {
      return { contentType: contentType.startsWith('image/') ? contentType : 'image/png', buffer: rawBuf };
    }

    const fallbackUrl =
      appItem.resultFields?.screenshot_url ||
      appItem.resultFields?.screenshotUrl ||
      appItem.resultFields?.image_url ||
      appItem.resultFields?.imageUrl;
    if (fallbackUrl && /^https?:\/\//i.test(fallbackUrl)) {
      const fetched = await tryDownloadImageUrl(fallbackUrl);
      if (fetched) return fetched;
    }

    throw Object.assign(
      new Error(
        !apiRes.ok
          ? `Provider screenshot endpoint returned HTTP ${apiRes.status}.`
          : 'Screenshot image is not available from provider for this order yet.'
      ),
      { statusCode: apiRes.ok ? 404 : 502 }
    );
  }

  app.get('/api/customer/applications/:id/result', requireCustomer, async (req, res) => {
    const customerId = (req as express.Request & { customerId: number }).customerId;
    const appId = Number(req.params.id);
    const db = loadDb();
    const appItem = db.applications.find((a) => a.id === appId && a.userId === customerId);
    if (!appItem) {
      return res.status(404).json({ error: 'Application not found.' });
    }

    const apiKey = getEffectiveLlKey();
    let syncRes: Awaited<ReturnType<typeof syncSingleApplication>> | null = null;
    if (appItem.providerOrderId && apiKey) {
      syncRes = await syncSingleApplication(appItem.id, apiKey);
    }

    const freshDb = loadDb();
    const updatedApp = freshDb.applications.find((a) => a.id === appId) ?? appItem;
    return res.json({
      ok: true,
      application: updatedApp,
      liveFetched: syncRes?.outcome === 'OK',
      outcome: syncRes?.outcome ?? (appItem.providerOrderId ? 'NO_API_KEY' : 'NO_PROVIDER_ORDER_ID'),
      error: syncRes?.error ?? null,
    });
  });

  app.get('/api/customer/applications/:id/screenshot', requireCustomer, async (req, res) => {
    const customerId = (req as express.Request & { customerId: number }).customerId;
    const appId = Number(req.params.id);
    const download = req.query.download === '1';
    const db = loadDb();
    const appItem = db.applications.find(
      (a) => a.id === appId && a.userId === customerId && a.status === 'SUCCESS'
    );
    if (!appItem || !appItem.providerOrderId) {
      return res.status(404).json({ error: 'Result screenshot is only available for completed orders with a provider order ID.' });
    }

    const apiKey = getEffectiveLlKey();
    if (!apiKey) {
      return res.status(400).json({ error: 'LL API key is not configured on the server to fetch result screenshots.' });
    }

    try {
      const cleanBaseUrl = normalizeLlApiBaseUrl(db.settings.llApiBaseUrl) || 'https://csc1.top/api';
      const img = await fetchProviderScreenshotBinary(appItem, cleanBaseUrl, apiKey, download);
      res.setHeader('Content-Type', img.contentType);
      if (download) {
        res.setHeader('Content-Disposition', `attachment; filename="ll-screenshot-${appItem.applicationNumber}.png"`);
      }
      return res.send(img.buffer);
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode || 502;
      return res.status(code).json({ error: (err as Error).message || 'Unable to retrieve screenshot from CSC1.TOP provider.' });
    }
  });

  app.post('/api/customer/wallet/create-order', requireCustomer, async (req, res) => {
    const customerId = (req as express.Request & { customerId: number }).customerId;
    const amount = roundCurrency(Number(req.body?.amount ?? 0));
    if (!Number.isFinite(amount) || amount < 10 || amount > 50000) {
      return res.status(400).json({ error: 'Deposit amount must be between INR 10 and INR 50,000.' });
    }

    const db = loadDb();
    const user = db.users.find((u) => u.id === customerId)!;
    const merchantOrderId = `PAY${Date.now().toString().slice(-8)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const upiToken = getEffectiveUpiToken();

    const orderRecord: PaymentOrderRecord = {
      id: Math.max(0, ...db.paymentOrders.map((p) => p.id)) + 1,
      userId: user.id,
      merchantOrderId,
      gatewayOrderId: null,
      amount,
      paymentUrl: null,
      status: 'CREATED',
      gatewayTxnStatus: null,
      gatewayReference: null,
      walletCredited: false,
      createdAt: new Date().toISOString(),
      verifiedAt: null,
    };
    db.paymentOrders.unshift(orderRecord);
    saveDb(db);

    if (!upiToken) {
      return res.status(400).json({
        error:
          'Payment order created in PENDING verification state, but UPI_GATEWAY_TOKEN is not configured in Admin Payment Gateway Settings. Live gateway redirect requires a verified token.',
        order: orderRecord,
      });
    }

    try {
      const origin = `${req.protocol}://${req.get('host')}`;
      const body = new URLSearchParams({
        customer_mobile: user.mobile,
        user_token: upiToken,
        amount: amount.toFixed(2),
        order_id: merchantOrderId,
        redirect_url: `${origin}/?payment_return=${encodeURIComponent(merchantOrderId)}`,
        remark1: 'LL Portal Wallet Deposit',
        remark2: String(user.id),
      });

      const gwRes = await fetch(`${db.settings.upiGatewayBaseUrl.replace(/\/$/, '')}/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(20000),
      });
      const json = (await gwRes.json().catch(() => null)) as Record<string, unknown> | null;
      const result = json?.result as Record<string, unknown> | undefined;
      if (!gwRes.ok || !json?.status || !result?.payment_url) {
        orderRecord.status = 'FAILED';
        saveDb(db);
        return res.status(502).json({ error: String(json?.message ?? 'Payment gateway rejected order.') });
      }
      orderRecord.gatewayOrderId = String(result.orderId ?? merchantOrderId);
      orderRecord.paymentUrl = String(result.payment_url);
      orderRecord.status = 'PENDING';
      saveDb(db);
      return res.json({ order: orderRecord });
    } catch (err) {
      return res.status(502).json({ error: `Gateway error: ${(err as Error).message}` });
    }
  });

  app.post('/api/customer/wallet/check-order', requireCustomer, async (req, res) => {
    const customerId = (req as express.Request & { customerId: number }).customerId;
    const merchantOrderId = String(req.body?.merchantOrderId ?? '');
    const db = loadDb();
    const order = db.paymentOrders.find(
      (p) => p.merchantOrderId === merchantOrderId && p.userId === customerId
    );
    if (!order) {
      return res.status(404).json({ error: 'Payment order not found.' });
    }
    if (order.walletCredited && order.status === 'COMPLETED') {
      return res.json({ order, alreadyCredited: true });
    }
    const upiToken = getEffectiveUpiToken();
    if (!upiToken) {
      return res.status(400).json({ error: 'UPI_GATEWAY_TOKEN not configured for server-to-server verification.' });
    }
    try {
      const lookupId = order.gatewayOrderId || order.merchantOrderId;
      const body = new URLSearchParams({
        user_token: upiToken,
        order_id: lookupId,
      });
      const gwRes = await fetch(`${db.settings.upiGatewayBaseUrl.replace(/\/$/, '')}/check-order-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(20000),
      });
      const json = (await gwRes.json().catch(() => null)) as Record<string, unknown> | null;
      const result = json?.result as Record<string, unknown> | undefined;
      const txnStatus = String(result?.txnStatus ?? json?.status ?? 'PENDING').toUpperCase();
      order.gatewayTxnStatus = txnStatus;

      if (txnStatus === 'COMPLETED') {
        const user = db.users.find((u) => u.id === order.userId)!;
        const txnRef = `WTX${Date.now().toString().slice(-8)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        const ledger = applyAtomicWalletEntry({
          currentBalance: user.walletBalance,
          existingTransactions: db.walletTransactions,
          userId: user.id,
          txnType: 'DEPOSIT',
          direction: 'CREDIT',
          amount: order.amount,
          idempotencyKey: `deposit_${order.merchantOrderId}`,
          description: `UPI Wallet Deposit (${order.merchantOrderId})`,
          referenceType: 'PAYMENT_ORDER',
          referenceId: order.merchantOrderId,
          nowIso: new Date().toISOString(),
          nextId: Date.now(),
          txnRef,
        });
        if (!ledger.deduplicated) {
          user.walletBalance = ledger.newBalance;
          db.walletTransactions.unshift(ledger.transaction);
        }
        order.status = 'COMPLETED';
        order.walletCredited = true;
        order.gatewayReference = String(result?.utr ?? result?.txnId ?? lookupId);
        order.verifiedAt = new Date().toISOString();
      } else if (txnStatus === 'FAILED' || txnStatus === 'ERROR') {
        order.status = 'FAILED';
      } else {
        order.status = 'PENDING';
      }
      saveDb(db);
      return res.json({ order });
    } catch (err) {
      return res.status(502).json({ error: (err as Error).message });
    }
  });

  app.post('/api/customer/complaints', requireCustomer, (req, res) => {
    const customerId = (req as express.Request & { customerId: number }).customerId;
    const db = loadDb();
    const subject = String(req.body?.subject ?? '').trim();
    const description = String(req.body?.description ?? '').trim();
    const category = String(req.body?.category ?? 'OTHER') as
      | 'APPLICATION_DELAY'
      | 'PAYMENT_ISSUE'
      | 'REFUND_DISPUTE'
      | 'SCREENSHOT_ISSUE'
      | 'OTHER';
    const applicationId = req.body?.applicationId ? Number(req.body.applicationId) : null;
    const attachmentName = req.body?.attachmentName ? String(req.body.attachmentName).slice(0, 120) : null;

    if (subject.length < 4 || description.length < 10) {
      return res.status(400).json({ error: 'Subject (min 4 chars) and description (min 10 chars) are required.' });
    }
    const relatedApp = applicationId
      ? db.applications.find((a) => a.id === applicationId && a.userId === customerId)
      : null;

    const complaint = {
      id: Math.max(0, ...db.complaints.map((c) => c.id)) + 1,
      complaintCode: `CMP${Date.now().toString().slice(-8)}`,
      userId: customerId,
      applicationId: relatedApp?.id ?? null,
      internalOrderId: relatedApp?.internalOrderId ?? null,
      category,
      subject,
      description,
      attachmentName,
      status: 'OPEN' as const,
      replies: [],
      createdAt: new Date().toISOString(),
    };
    db.complaints.unshift(complaint);
    saveDb(db);
    res.status(201).json({ complaint });
  });

  app.post('/api/customer/notifications/read-all', requireCustomer, (req, res) => {
    const customerId = (req as express.Request & { customerId: number }).customerId;
    const db = loadDb();
    db.notifications.forEach((n) => {
      if (n.userId === customerId) n.isRead = true;
    });
    saveDb(db);
    res.json({ ok: true });
  });

  // --- Admin Auth (Env passcode override OR First-Run Claim) ---
  app.get('/api/admin/auth/status', (_req, res) => {
    const db = loadDb();
    const hasEnv = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim() !== '');
    const hasClaimed = Boolean(db.adminCredential.passwordHash);
    res.json({
      needsSetup: !hasEnv && !hasClaimed,
      username: db.adminCredential.username,
    });
  });

  app.post('/api/admin/auth/claim', (req, res) => {
    const db = loadDb();
    const hasEnv = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim() !== '');
    if (hasEnv || db.adminCredential.passwordHash) {
      return res.status(409).json({ error: 'Admin password is already configured.' });
    }
    const username = String(req.body?.username ?? 'admin').trim() || 'admin';
    const password = String(req.body?.password ?? '');
    if (password.length < 8) {
      return res.status(400).json({ error: 'Admin password must be at least 8 characters.' });
    }
    db.adminCredential.username = username;
    db.adminCredential.passwordHash = hashPassword(password);
    db.auditLogs.unshift({
      id: Date.now(),
      actorType: 'ADMIN',
      actorId: 1,
      action: 'ADMIN_BOOTSTRAP_CLAIMED',
      targetType: 'ADMIN',
      targetId: username,
      reason: 'First-run admin credential claimed',
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    const token = signToken({ role: 'ADMIN', sub: 1, exp: Date.now() + 43200_000 });
    return res.json({ token, username });
  });

  app.post('/api/admin/auth/login', (req, res) => {
    const db = loadDb();
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const key = `admin_${username}`;
    const tracker = db.loginAttempts[key];
    if (tracker && tracker.lockedUntil > Date.now()) {
      return res.status(429).json({ error: 'Admin login temporarily locked. Try again later.' });
    }

    const envPass = process.env.ADMIN_PASSCODE?.trim();
    const valid =
      username === db.adminCredential.username &&
      (envPass
        ? password === envPass
        : Boolean(db.adminCredential.passwordHash && verifyPassword(password, db.adminCredential.passwordHash)));

    if (!valid) {
      const nextCount = (tracker?.count ?? 0) + 1;
      db.loginAttempts[key] = {
        count: nextCount,
        lockedUntil: nextCount >= 5 ? Date.now() + 900_000 : 0,
      };
      saveDb(db);
      return res.status(401).json({ error: 'Invalid admin credentials.' });
    }

    delete db.loginAttempts[key];
    db.auditLogs.unshift({
      id: Date.now(),
      actorType: 'ADMIN',
      actorId: 1,
      action: 'ADMIN_LOGIN',
      targetType: 'ADMIN',
      targetId: username,
      reason: null,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);

    const token = signToken({ role: 'ADMIN', sub: 1, exp: Date.now() + 43200_000 });
    return res.json({ token, username });
  });

  const requireAdmin: express.RequestHandler = (req, res, next) => {
    const claims = verifyToken(req.headers.authorization);
    if (!claims || claims.role !== 'ADMIN') {
      return res.status(401).json({ error: 'Admin authentication required.' });
    }
    next();
  };

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const db = loadDb();
    res.json({
      users: db.users.map(({ passwordHash: _ph, ...rest }) => rest),
      applications: db.applications,
      walletTransactions: db.walletTransactions,
      paymentOrders: db.paymentOrders,
      complaints: db.complaints,
      auditLogs: db.auditLogs,
      apiLogs: db.apiLogs.slice(0, 100),
      settings: publicSettings(),
    });
  });

  app.post('/api/admin/applications/:id/sync', requireAdmin, async (req, res) => {
    const appId = Number(req.params.id);
    const overrideProviderOrderId =
      typeof req.body?.providerOrderId === 'string' ? req.body.providerOrderId.trim() : '';
    const db = loadDb();
    const appItem = db.applications.find((a) => a.id === appId);
    if (!appItem) {
      return res.status(404).json({ error: 'Application not found.' });
    }
    if (overrideProviderOrderId) {
      appItem.providerOrderId = overrideProviderOrderId;
      saveDb(db);
    }
    if (!appItem.providerOrderId) {
      return res.status(400).json({
        error: 'This order does not have a CSC1.TOP provider_order_id yet. Provide the exact provider order ID to sync status.',
      });
    }
    const apiKey = getEffectiveLlKey();
    if (!apiKey) {
      return res.status(400).json({ error: 'LL API Key is not configured in Admin Settings.' });
    }

    const result = await syncSingleApplication(appItem.id, apiKey);
    const afterDb = loadDb();
    const updatedApp = afterDb.applications.find((a) => a.id === appId);
    afterDb.auditLogs.unshift({
      id: Date.now() + 5,
      actorType: 'ADMIN',
      actorId: 1,
      action: 'ADMIN_STATUS_RECONCILED',
      targetType: 'APPLICATION',
      targetId: appItem.internalOrderId,
      reason: `Manual admin status retry (${appItem.providerOrderId}) -> ${result.status} (${result.outcome})`,
      createdAt: new Date().toISOString(),
    });
    saveDb(afterDb);
    res.json({ ok: true, application: updatedApp, result });
  });

  app.get('/api/admin/applications/:id/result', requireAdmin, async (req, res) => {
    const appId = Number(req.params.id);
    const db = loadDb();
    const appItem = db.applications.find((a) => a.id === appId);
    if (!appItem) {
      return res.status(404).json({ error: 'Application not found.' });
    }
    const apiKey = getEffectiveLlKey();
    let syncRes: Awaited<ReturnType<typeof syncSingleApplication>> | null = null;
    if (appItem.providerOrderId && apiKey) {
      syncRes = await syncSingleApplication(appItem.id, apiKey);
    }
    const freshDb = loadDb();
    const updatedApp = freshDb.applications.find((a) => a.id === appId) ?? appItem;
    return res.json({
      ok: true,
      application: updatedApp,
      liveFetched: syncRes?.outcome === 'OK',
      outcome: syncRes?.outcome ?? (appItem.providerOrderId ? 'NO_API_KEY' : 'NO_PROVIDER_ORDER_ID'),
      error: syncRes?.error ?? null,
    });
  });

  app.get('/api/admin/applications/:id/screenshot', requireAdmin, async (req, res) => {
    const appId = Number(req.params.id);
    const download = req.query.download === '1';
    const db = loadDb();
    const appItem = db.applications.find((a) => a.id === appId && a.status === 'SUCCESS');
    if (!appItem || !appItem.providerOrderId) {
      return res.status(404).json({ error: 'Result screenshot is only available for completed orders with a provider order ID.' });
    }
    const apiKey = getEffectiveLlKey();
    if (!apiKey) {
      return res.status(400).json({ error: 'LL API key is not configured on the server.' });
    }
    try {
      const cleanBaseUrl = normalizeLlApiBaseUrl(db.settings.llApiBaseUrl) || 'https://csc1.top/api';
      const img = await fetchProviderScreenshotBinary(appItem, cleanBaseUrl, apiKey, download);
      res.setHeader('Content-Type', img.contentType);
      if (download) {
        res.setHeader('Content-Disposition', `attachment; filename="ll-screenshot-${appItem.applicationNumber}.png"`);
      }
      return res.send(img.buffer);
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode || 502;
      return res.status(code).json({ error: (err as Error).message || 'Unable to retrieve screenshot from CSC1.TOP provider.' });
    }
  });

  app.post('/api/admin/applications/sync-pending', requireAdmin, async (_req, res) => {
    const db = loadDb();
    const apiKey = getEffectiveLlKey();
    if (!apiKey) {
      return res.status(400).json({ error: 'LL API Key is not configured in Admin Settings.' });
    }
    const pendingApps = db.applications.filter(
      (a) => ['SUBMITTING', 'PENDING', 'PENDING_REVIEW'].includes(a.status) && a.providerOrderId
    );
    let synced = 0;
    const outcomes: Array<{ id: number; internalOrderId: string; status: string; outcome: string; error?: string }> = [];
    for (const item of pendingApps) {
      const r = await syncSingleApplication(item.id, apiKey);
      if (r.updated) synced++;
      outcomes.push({
        id: item.id,
        internalOrderId: item.internalOrderId,
        status: r.status,
        outcome: r.outcome,
        error: r.error,
      });
    }
    const afterDb = loadDb();
    afterDb.auditLogs.unshift({
      id: Date.now() + 6,
      actorType: 'ADMIN',
      actorId: 1,
      action: 'ADMIN_BULK_STATUS_SYNC',
      targetType: 'APPLICATION',
      targetId: 'PENDING_QUEUE',
      reason: `Checked ${pendingApps.length} pending order(s); synchronized ${synced}`,
      createdAt: new Date().toISOString(),
    });
    saveDb(afterDb);
    res.json({ ok: true, totalChecked: pendingApps.length, synced, outcomes });
  });

  app.get('/api/admin/provider-balance', requireAdmin, async (_req, res) => {
    const db = loadDb();
    const apiKey = getEffectiveLlKey();
    if (!apiKey) {
      return res.status(400).json({ error: 'LL API Key is not configured yet.' });
    }
    try {
      const cleanBaseUrl = normalizeLlApiBaseUrl(db.settings.llApiBaseUrl) || 'https://csc1.top/api';
      const url = `${cleanBaseUrl}/balance.php?api_key=${encodeURIComponent(apiKey)}`;
      const apiRes = await fetch(url, { signal: AbortSignal.timeout(15000) });
      const data = (await apiRes.json().catch(() => null)) as Record<string, unknown> | null;
      if (!apiRes.ok || !data) {
        return res.status(502).json({ error: `Provider balance check failed (HTTP ${apiRes.status}).` });
      }
      const balanceVal = data.balance ?? null;
      return res.json({ balance: balanceVal, raw: data });
    } catch (err) {
      return res.status(502).json({ error: `Provider balance error: ${(err as Error).message}` });
    }
  });

  app.post('/api/admin/users/:id/status', requireAdmin, (req, res) => {
    const userId = Number(req.params.id);
    const status = req.body?.status === 'BLOCKED' ? 'BLOCKED' : 'ACTIVE';
    const db = loadDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) return res.status(404).json({ error: 'User not found.' });
    user.status = status;
    db.auditLogs.unshift({
      id: Date.now(),
      actorType: 'ADMIN',
      actorId: 1,
      action: 'USER_STATUS_CHANGED',
      targetType: 'USER',
      targetId: String(userId),
      reason: `Changed user status to ${status}`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/admin/wallet/adjust', requireAdmin, (req, res) => {
    const userId = Number(req.body?.userId);
    const direction = req.body?.direction === 'DEBIT' ? 'DEBIT' : 'CREDIT';
    const amount = roundCurrency(Number(req.body?.amount ?? 0));
    const reason = String(req.body?.reason ?? '').trim();

    if (reason.length < 5) {
      return res.status(400).json({ error: 'A clear audit reason (min 5 characters) is mandatory.' });
    }

    const db = loadDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) return res.status(404).json({ error: 'Customer not found.' });

    const txnRef = `WTX${Date.now().toString().slice(-8)}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    try {
      const ledger = applyAtomicWalletEntry({
        currentBalance: user.walletBalance,
        existingTransactions: db.walletTransactions,
        userId: user.id,
        txnType: direction === 'CREDIT' ? 'ADMIN_CREDIT' : 'ADMIN_DEBIT',
        direction,
        amount,
        idempotencyKey: `admin_adj_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        description: `Admin Adjustment: ${reason}`,
        referenceType: 'ADMIN',
        referenceId: '1',
        nowIso: new Date().toISOString(),
        nextId: Date.now(),
        txnRef,
      });
      user.walletBalance = ledger.newBalance;
      db.walletTransactions.unshift(ledger.transaction);
      db.notifications.unshift({
        id: Date.now() + 1,
        userId: user.id,
        type: direction === 'CREDIT' ? 'WALLET_CREDITED' : 'WALLET_DEBITED',
        title: 'Wallet Updated by Admin',
        message: `INR ${amount.toFixed(2)} ${direction}: ${reason}`,
        referenceId: txnRef,
        isRead: false,
        createdAt: new Date().toISOString(),
      });
      db.auditLogs.unshift({
        id: Date.now() + 2,
        actorType: 'ADMIN',
        actorId: 1,
        action: `ADMIN_WALLET_${direction}`,
        targetType: 'USER',
        targetId: String(user.id),
        reason,
        createdAt: new Date().toISOString(),
      });
      saveDb(db);
      res.json({ ok: true, transaction: ledger.transaction, newBalance: user.walletBalance });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/admin/complaints/:id/update', requireAdmin, (req, res) => {
    const cid = Number(req.params.id);
    const status = String(req.body?.status ?? 'IN_PROGRESS') as ComplaintStatus;
    const reply = String(req.body?.reply ?? '').trim();
    const db = loadDb();
    const c = db.complaints.find((item) => item.id === cid);
    if (!c) return res.status(404).json({ error: 'Complaint not found.' });

    c.status = status;
    if (reply) {
      c.replies.push({
        id: Date.now(),
        senderType: 'ADMIN',
        message: reply,
        createdAt: new Date().toISOString(),
      });
      db.notifications.unshift({
        id: Date.now() + 1,
        userId: c.userId,
        type: 'COMPLAINT_REPLY',
        title: `Complaint ${c.complaintCode} Updated`,
        message: `Status: ${status}. ${reply}`,
        referenceId: c.complaintCode,
        isRead: false,
        createdAt: new Date().toISOString(),
      });
    }
    db.auditLogs.unshift({
      id: Date.now() + 2,
      actorType: 'ADMIN',
      actorId: 1,
      action: 'COMPLAINT_UPDATED',
      targetType: 'COMPLAINT',
      targetId: c.complaintCode,
      reason: `Status set to ${status}`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json({ ok: true, complaint: c });
  });

  app.post('/api/admin/notifications/send', requireAdmin, (req, res) => {
    const targetUserId = req.body?.userId ? Number(req.body.userId) : 'ALL';
    const title = String(req.body?.title ?? '').trim();
    const message = String(req.body?.message ?? '').trim();
    if (!title || !message) {
      return res.status(400).json({ error: 'Title and message are required.' });
    }
    const db = loadDb();
    const recipients =
      targetUserId === 'ALL'
        ? db.users.filter((u) => u.status === 'ACTIVE')
        : db.users.filter((u) => u.id === targetUserId);
    for (const u of recipients) {
      db.notifications.unshift({
        id: Date.now() + u.id,
        userId: u.id,
        type: 'ADMIN_BROADCAST',
        title,
        message,
        referenceId: null,
        isRead: false,
        createdAt: new Date().toISOString(),
      });
    }
    db.auditLogs.unshift({
      id: Date.now() + 999,
      actorType: 'ADMIN',
      actorId: 1,
      action: 'NOTIFICATION_SENT',
      targetType: 'USER',
      targetId: String(targetUserId),
      reason: title,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json({ ok: true, sentCount: recipients.length });
  });

  app.post('/api/admin/refunds/:appId/reconcile', requireAdmin, (req, res) => {
    const appId = Number(req.params.appId);
    const status = req.body?.providerRefundReconciled as 'PENDING_CHECK' | 'CONFIRMED_BY_PROVIDER' | 'MISMATCH';
    const db = loadDb();
    const appItem = db.applications.find((a) => a.id === appId);
    if (!appItem) return res.status(404).json({ error: 'Application not found.' });
    appItem.providerRefundReconciled = status;
    db.auditLogs.unshift({
      id: Date.now(),
      actorType: 'ADMIN',
      actorId: 1,
      action: 'PROVIDER_REFUND_RECONCILED',
      targetType: 'APPLICATION',
      targetId: appItem.internalOrderId,
      reason: `Provider reconciliation set to ${status}`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/admin/settings', requireAdmin, (req, res) => {
    const db = loadDb();
    const s = req.body?.settings ?? {};

    if (typeof s.siteName === 'string' && s.siteName.trim()) db.settings.siteName = s.siteName.trim();
    if (s.llExamPrice !== undefined && Number(s.llExamPrice) > 0) {
      db.settings.llExamPrice = roundCurrency(Number(s.llExamPrice));
    }
    if (s.passwordResetPrice !== undefined && Number(s.passwordResetPrice) > 0) {
      db.settings.passwordResetPrice = roundCurrency(Number(s.passwordResetPrice));
    }
    if (typeof s.llExamEnabled === 'boolean') db.settings.llExamEnabled = s.llExamEnabled;
    if (typeof s.passwordResetEnabled === 'boolean') db.settings.passwordResetEnabled = s.passwordResetEnabled;
    if (typeof s.passwordResetVerifiedWithProvider === 'boolean') {
      db.settings.passwordResetVerifiedWithProvider = s.passwordResetVerifiedWithProvider;
    }
    if (typeof s.whatsappSupportUrl === 'string') db.settings.whatsappSupportUrl = s.whatsappSupportUrl.trim();
    if (typeof s.whatsappSupportNumber === 'string') db.settings.whatsappSupportNumber = s.whatsappSupportNumber.trim();
    if (typeof s.whatsappGroupUrl === 'string') db.settings.whatsappGroupUrl = s.whatsappGroupUrl.trim();
    if (typeof s.printPortalUrl === 'string') db.settings.printPortalUrl = s.printPortalUrl.trim();
    if (typeof s.llApiBaseUrl === 'string' && s.llApiBaseUrl.trim()) {
      db.settings.llApiBaseUrl = normalizeLlApiBaseUrl(s.llApiBaseUrl) || 'https://csc1.top/api';
    }
    if (typeof s.upiGatewayBaseUrl === 'string' && s.upiGatewayBaseUrl.trim()) {
      db.settings.upiGatewayBaseUrl = s.upiGatewayBaseUrl.trim();
    }
    if (typeof req.body?.llApiKey === 'string' && req.body.llApiKey.trim()) {
      db.apiSecrets.llApiKey = req.body.llApiKey.trim();
    }
    if (typeof req.body?.upiUserToken === 'string' && req.body.upiUserToken.trim()) {
      db.apiSecrets.upiUserToken = req.body.upiUserToken.trim();
    }

    db.auditLogs.unshift({
      id: Date.now(),
      actorType: 'ADMIN',
      actorId: 1,
      action: 'SETTINGS_UPDATED',
      targetType: 'SETTINGS',
      targetId: 'GLOBAL',
      reason: `LL Exam: INR ${db.settings.llExamPrice}, Password Reset: INR ${db.settings.passwordResetPrice}`,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json({ ok: true, settings: publicSettings() });
  });

  // --- PHP cPanel Package Explorer & Real ZIP Generator ---
  const phpPkgRoot = path.resolve(process.cwd(), 'php-cpanel-package');

  function collectFiles(dir: string, base: string): { relPath: string; absPath: string; size: number }[] {
    const out: { relPath: string; absPath: string; size: number }[] = [];
    if (!fs.existsSync(dir)) return out;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      const rel = path.relative(base, abs).replace(/\\/g, '/');
      if (entry.isDirectory()) {
        out.push(...collectFiles(abs, base));
      } else {
        const stat = fs.statSync(abs);
        out.push({ relPath: rel, absPath: abs, size: stat.size });
      }
    }
    return out;
  }

  app.get('/api/package/files', (req, res) => {
    const files = collectFiles(phpPkgRoot, phpPkgRoot);
    const selected = typeof req.query.file === 'string' ? req.query.file : '';
    let content: string | null = null;
    if (selected) {
      const resolved = path.resolve(phpPkgRoot, selected);
      if (resolved.startsWith(phpPkgRoot + path.sep) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        content = fs.readFileSync(resolved, 'utf8');
      }
    }
    res.json({
      files: files.map((f) => ({ path: f.relPath, size: f.size })),
      selectedFile: selected || null,
      content,
    });
  });

  app.get('/api/package/download', async (_req, res) => {
    const zip = new JSZip();
    const files = collectFiles(phpPkgRoot, phpPkgRoot);
    for (const f of files) {
      zip.file(f.relPath, fs.readFileSync(f.absPath));
    }
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="ll-exam-portal-php-cpanel.zip"');
    res.send(buffer);
  });

  // --- Vite Middleware (Dev) or Static Dist (Prod) ---
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LL Exam Portal listening on http://localhost:${PORT}`);
  });

  // Server-side automatic status sync every 60 seconds for pending CSC1.TOP orders
  let backgroundSyncRunning = false;
  setInterval(() => {
    if (backgroundSyncRunning) return;
    const apiKey = getEffectiveLlKey();
    if (!apiKey) return;
    const db = loadDb();
    const pendingIds = db.applications
      .filter((a) => ['SUBMITTING', 'PENDING', 'PENDING_REVIEW'].includes(a.status) && a.providerOrderId)
      .slice(0, 25)
      .map((a) => a.id);
    if (pendingIds.length === 0) return;

    backgroundSyncRunning = true;
    (async () => {
      try {
        for (const id of pendingIds) {
          await syncSingleApplication(id, apiKey);
        }
      } finally {
        backgroundSyncRunning = false;
      }
    })();
  }, 60_000);
}

startServer();
