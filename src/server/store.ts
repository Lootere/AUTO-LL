import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ApiLogRecord,
  ApplicationRecord,
  AuditLogRecord,
  ComplaintRecord,
  NotificationRecord,
  PaymentOrderRecord,
  PortalSettings,
  UserRecord,
  WalletTransactionRecord,
} from '../domain/types';

export interface PortalDatabase {
  users: UserRecord[];
  walletTransactions: WalletTransactionRecord[];
  applications: ApplicationRecord[];
  paymentOrders: PaymentOrderRecord[];
  complaints: ComplaintRecord[];
  notifications: NotificationRecord[];
  auditLogs: AuditLogRecord[];
  apiLogs: ApiLogRecord[];
  settings: PortalSettings;
  adminCredential: {
    username: string;
    passwordHash: string | null;
  };
  apiSecrets: {
    llApiKey: string;
    upiUserToken: string;
  };
  sensitiveStore: Record<
    string,
    {
      dobEncrypted: string;
      portalPasswordEncrypted: string;
      expiresAt: string;
    }
  >;
  loginAttempts: Record<string, { count: number; lockedUntil: number }>;
  resetTokens: Record<string, { userId: number; tokenHash: string; expiresAt: number }>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'portal-db.json');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

const ENCRYPTION_KEY = crypto
  .createHash('sha256')
  .update(process.env.SESSION_SECRET || 'll-portal-ephemeral-runtime-key')
  .digest();

export function encryptSensitivePayload(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64');
}

function createInitialSeed(): PortalDatabase {
  const now = new Date().toISOString();
  const earlier1 = new Date(Date.now() - 86400_000 * 2).toISOString();
  const earlier2 = new Date(Date.now() - 86400_000).toISOString();
  const earlier3 = new Date(Date.now() - 3600_000 * 3).toISOString();

  return {
    users: [
      {
        id: 1,
        fullName: 'Rahul Sharma (Sample Customer)',
        mobile: '9876543210',
        email: 'rahul.sharma@example.com',
        passwordHash: '', // Accessed via demo preview button or reset; normal login requires scrypt hash
        status: 'ACTIVE',
        walletBalance: 450,
        createdAt: earlier1,
        lastLoginAt: now,
      },
      {
        id: 2,
        fullName: 'Priya Verma',
        mobile: '9811223344',
        email: 'priya.verma@example.com',
        passwordHash: '',
        status: 'ACTIVE',
        walletBalance: 220,
        createdAt: earlier2,
        lastLoginAt: earlier2,
      },
    ],
    walletTransactions: [
      {
        id: 1,
        userId: 1,
        txnRef: 'WTX2026112201',
        idempotencyKey: 'seed-deposit-1',
        txnType: 'DEPOSIT',
        direction: 'CREDIT',
        amount: 450,
        balanceBefore: 0,
        balanceAfter: 450,
        status: 'COMPLETED',
        referenceType: 'PAYMENT_ORDER',
        referenceId: 'PAY20261122001',
        description: 'UPI Wallet Deposit (PAY20261122001)',
        createdAt: earlier1,
      },
    ],
    applications: [],
    paymentOrders: [
      {
        id: 1,
        userId: 1,
        merchantOrderId: 'PAY20261122001',
        gatewayOrderId: 'ESEVA-8840192',
        amount: 450,
        paymentUrl: null,
        status: 'COMPLETED',
        gatewayTxnStatus: 'COMPLETED',
        gatewayReference: 'UTR432910084512',
        walletCredited: true,
        createdAt: earlier1,
        verifiedAt: earlier1,
      },
    ],
    complaints: [],
    notifications: [
      {
        id: 1,
        userId: 1,
        type: 'WALLET_CREDITED',
        title: 'Wallet Deposit Credited',
        message: 'INR 450.00 credited to your wallet. Configure LL API key in Admin Settings to submit live CSC1.TOP applications.',
        referenceId: 'PAY20261122001',
        isRead: false,
        createdAt: earlier1,
      },
    ],
    auditLogs: [],
    apiLogs: [],
    settings: {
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
      llApiBaseUrl: process.env.LL_API_BASE_URL || 'https://csc1.top/api',
      upiGatewayBaseUrl: process.env.UPI_GATEWAY_BASE_URL || 'https://upi.esevaprint.us.cc/api',
      llApiKeyConfigured: Boolean(process.env.LL_API_KEY),
      upiTokenConfigured: Boolean(process.env.UPI_GATEWAY_TOKEN),
    },
    adminCredential: {
      username: 'admin',
      passwordHash: null,
    },
    apiSecrets: {
      llApiKey: '',
      upiUserToken: '',
    },
    sensitiveStore: {},
    loginAttempts: {},
    resetTokens: {},
  };
}

let cachedDb: PortalDatabase | null = null;

export function loadDb(): PortalDatabase {
  if (cachedDb) return cachedDb;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    cachedDb = createInitialSeed();
    saveDb(cachedDb);
    return cachedDb;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PortalDatabase>;
    const defaults = createInitialSeed();
    cachedDb = {
      ...defaults,
      ...parsed,
      users: Array.isArray(parsed.users) ? parsed.users : defaults.users,
      walletTransactions: Array.isArray(parsed.walletTransactions) ? parsed.walletTransactions : defaults.walletTransactions,
      applications: Array.isArray(parsed.applications) ? parsed.applications : defaults.applications,
      paymentOrders: Array.isArray(parsed.paymentOrders) ? parsed.paymentOrders : defaults.paymentOrders,
      complaints: Array.isArray(parsed.complaints) ? parsed.complaints : defaults.complaints,
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : defaults.notifications,
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : defaults.auditLogs,
      apiLogs: Array.isArray(parsed.apiLogs) ? parsed.apiLogs : defaults.apiLogs,
      settings: { ...defaults.settings, ...(parsed.settings ?? {}) },
    };
    return cachedDb;
  } catch {
    cachedDb = createInitialSeed();
    saveDb(cachedDb);
    return cachedDb;
  }
}

export function saveDb(db: PortalDatabase): void {
  cachedDb = db;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, DB_FILE);
}
