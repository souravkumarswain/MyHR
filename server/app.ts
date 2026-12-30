import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import {
  checkDatabaseHealth,
  createNewCompanyWorkspace,
  decryptPasswordVault,
  deleteAdminResetRecord,
  encryptPasswordVault,
  findCompanyExact,
  flushDirtyCompanies,
  getAdminResetRecord,
  getDb,
  getDbRequestContext,
  getLocalDateStr,
  getSessionSecret,
  getStore,
  getTimeStr,
  hashPassword,
  haversineMeters,
  isPostgresConfigured,
  isWfhAllowedForDate,
  parseTimeMinutes,
  runWithDbContext,
  saveDb,
  setAdminResetRecord,
  syncStoreFromPostgres,
  toPrivateEmployee,
  toPublicEmployee,
  verifyPassword,
} from './db.ts';
import type { DatabaseState, StoredEmployee } from './db.ts';
import { generateMonthlyAttendanceWorkbook } from './excel.ts';
import {
  AADHAAR_REGEX,
  PAN_REGEX,
  UAN_REGEX,
  WORK_EMAIL_REGEX,
  checkEmailDomainMx,
  dispatchAdminPasswordResetCode,
  dispatchPortalRegistrationConfirmation,
  isSmtpConfigured,
} from './mailer.ts';
import { computePayrollAndTaxStatement } from '../src/lib/payrollTaxEngine.ts';
import type {
  AssetCategory,
  CandidateStage,
  ExpenseCategory,
  Gender,
  LeaveBalance,
  LeaveType,
  MonthlyAttendanceOverride,
  Role,
  TaxProfile,
  TicketCategory,
  WorkMode,
} from '../src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

interface TokenPayload {
  uid: string;
  cid: string;
  role: Role;
  tv: number;
  exp: number;
}

interface AuthedRequest extends Request {
  currentUser?: StoredEmployee;
  company?: DatabaseState;
}

function validateNewPassword(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return 'Password is required.';
  }
  const pwd = raw.trim();
  if (pwd.length < 8 || pwd.length > 128) {
    return 'Password must be between 8 and 128 characters.';
  }
  if (!/[A-Za-z]/.test(pwd) || !/[0-9]/.test(pwd)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

function isValidLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180
  );
}

function resolveSafePortalUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // fallback below
    }
  }
  const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || req.get('host') || `localhost:${PORT}`;
  const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(host)
    ? host
    : `localhost:${PORT}`;
  const proto = req.protocol === 'https' ? 'https' : 'http';
  return `${proto}://${safeHost}`;
}

function parseGender(val: unknown): Gender | undefined {
  if (
    val === 'MALE' ||
    val === 'FEMALE' ||
    val === 'OTHER' ||
    val === 'PREFER_NOT_TO_SAY'
  ) {
    return val;
  }
  return undefined;
}

function genderPlaceholderAvatar(gender?: Gender): string {
  if (gender === 'FEMALE') return 'emoji:FEMALE';
  if (gender === 'MALE') return 'emoji:MALE';
  return 'emoji:OTHER';
}

function sanitizeAvatarUrl(
  raw: unknown,
  gender?: Gender
): { ok: true; value: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: genderPlaceholderAvatar(gender) };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Invalid profile picture value.' };
  }
  const val = raw.trim();
  if (!val || val === 'emoji:AUTO') {
    return { ok: true, value: genderPlaceholderAvatar(gender) };
  }
  if (val === 'emoji:MALE' || val === 'emoji:FEMALE' || val === 'emoji:OTHER') {
    return { ok: true, value: genderPlaceholderAvatar(gender) || val };
  }
  if (
    (val.startsWith('/src/assets/') || val.startsWith('/assets/')) &&
    !val.includes('..') &&
    val.length <= 300
  ) {
    return { ok: true, value: val };
  }
  if (val.length <= 500) {
    try {
      const parsed = new URL(val);
      const isLocalHttp =
        parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
      if (parsed.protocol === 'https:' || isLocalHttp) {
        return { ok: true, value: parsed.toString() };
      }
    } catch {
      // fall through
    }
  }
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val) &&
    val.length <= 400000
  ) {
    return { ok: true, value: val };
  }
  return {
    ok: false,
    error: 'Profile picture must be a PNG, JPEG, WEBP, GIF image (max 300 KB) or an HTTPS image URL.',
  };
}

function signToken(payload: TokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf-8');
  const expBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as TokenPayload;
    if (!parsed.uid || !parsed.cid || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function resolveAuthenticatedContext(req: AuthedRequest): {
  user: StoredEmployee;
  db: DatabaseState;
} | null {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;
  const db = findCompanyExact(payload.cid);
  if (!db) return null;
  const user = db.employees.find((e) => e.id === payload.uid && e.status === 'ACTIVE');
  if (!user) return null;
  if (payload.role !== user.role) return null;
  if ((payload.tv ?? 1) !== (user.tokenVersion ?? 1)) return null;
  return { user, db };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const ctx = resolveAuthenticatedContext(req);
  if (!ctx) {
    res.status(401).json({ error: 'Authentication required or session expired.' });
    return;
  }
  req.currentUser = ctx.user;
  req.company = ctx.db;
  next();
}

function hideNonAdminRoutes(req: AuthedRequest, res: Response, next: NextFunction): void {
  const ctx = resolveAuthenticatedContext(req);
  if (!ctx || ctx.user.role !== 'ADMIN') {
    res.status(404).json({ error: 'Not found.' });
    return;
  }
  req.currentUser = ctx.user;
  req.company = ctx.db;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.currentUser || req.currentUser.role !== 'ADMIN') {
    res.status(404).json({ error: 'Not found.' });
    return;
  }
  next();
}

function requireHrOrAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (
    !req.currentUser ||
    (req.currentUser.role !== 'ADMIN' && req.currentUser.role !== 'HR')
  ) {
    res.status(403).json({ error: 'HR or Administrator privileges required.' });
    return;
  }
  next();
}

function sanitizeTaxProfile(raw: unknown, existing?: TaxProfile): TaxProfile {
  const src =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const prev = existing || {};
  const nonNeg = (val: unknown, fallback = 0) => {
    if (val === undefined) return fallback;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fallback;
  };
  const signedNum = (val: unknown, fallback = 0) => {
    if (val === undefined) return fallback;
    const n = Number(val);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : fallback;
  };

  let monthlyTdsOverrides: Record<string, number> = {
    ...(prev.monthlyTdsOverrides || {}),
  };
  if (src.monthlyTdsOverrides && typeof src.monthlyTdsOverrides === 'object') {
    const nextOverrides: Record<string, number> = {};
    for (const [k, v] of Object.entries(
      src.monthlyTdsOverrides as Record<string, unknown>
    )) {
      if (
        /^\d{4}-\d{2}$/.test(k) &&
        v !== null &&
        v !== undefined &&
        v !== ''
      ) {
        const num = Number(v);
        if (Number.isFinite(num) && num >= 0) {
          nextOverrides[k] = Math.round(num * 100) / 100;
        }
      }
    }
    monthlyTdsOverrides = nextOverrides;
  }

  let monthlyAttendanceOverrides: Record<string, MonthlyAttendanceOverride> = {
    ...(prev.monthlyAttendanceOverrides || {}),
  };
  if (
    src.monthlyAttendanceOverrides &&
    typeof src.monthlyAttendanceOverrides === 'object'
  ) {
    const nextAtt: Record<string, MonthlyAttendanceOverride> = {};
    for (const [k, v] of Object.entries(
      src.monthlyAttendanceOverrides as Record<string, unknown>
    )) {
      if (/^\d{4}-\d{2}$/.test(k) && v && typeof v === 'object') {
        const obj = v as Record<string, unknown>;
        const item: MonthlyAttendanceOverride = {};
        if (obj.totalWorkingDays !== undefined && obj.totalWorkingDays !== '') {
          const twd = Number(obj.totalWorkingDays);
          if (Number.isFinite(twd) && twd >= 0 && twd <= 31) {
            item.totalWorkingDays = Math.round(twd * 100) / 100;
          }
        }
        if (obj.lopDays !== undefined && obj.lopDays !== '') {
          const lop = Number(obj.lopDays);
          if (Number.isFinite(lop) && lop >= 0 && lop <= 31) {
            item.lopDays = Math.round(lop * 100) / 100;
          }
        }
        if (item.totalWorkingDays !== undefined || item.lopDays !== undefined) {
          nextAtt[k] = item;
        }
      }
    }
    monthlyAttendanceOverrides = nextAtt;
  }

  return {
    taxRegime:
      src.taxRegime === 'OLD' || src.taxRegime === 'NEW'
        ? src.taxRegime
        : prev.taxRegime ?? 'NEW',
    seniority:
      src.seniority === 'GENERAL' ||
      src.seniority === 'SENIOR' ||
      src.seniority === 'SUPER_SENIOR'
        ? src.seniority
        : prev.seniority ?? 'GENERAL',
    tdsMode:
      src.tdsMode === 'MANUAL' || src.tdsMode === 'AUTO'
        ? src.tdsMode
        : prev.tdsMode ?? 'AUTO',
    annualBonusOrArrears: nonNeg(
      src.annualBonusOrArrears,
      prev.annualBonusOrArrears ?? 0
    ),
    perquisites17_2: nonNeg(src.perquisites17_2, prev.perquisites17_2 ?? 0),
    profitsInLieu17_3: nonNeg(src.profitsInLieu17_3, prev.profitsInLieu17_3 ?? 0),
    otherEmployerSalary1_e: nonNeg(
      src.otherEmployerSalary1_e,
      prev.otherEmployerSalary1_e ?? 0
    ),
    otherEmployerTdsPaid: nonNeg(
      src.otherEmployerTdsPaid,
      prev.otherEmployerTdsPaid ?? 0
    ),
    sec10_5_lta: nonNeg(src.sec10_5_lta, prev.sec10_5_lta ?? 0),
    sec10_10_gratuity: nonNeg(src.sec10_10_gratuity, prev.sec10_10_gratuity ?? 0),
    sec10_10A_pension: nonNeg(src.sec10_10A_pension, prev.sec10_10A_pension ?? 0),
    sec10_10AA_leaveEncashment: nonNeg(
      src.sec10_10AA_leaveEncashment,
      prev.sec10_10AA_leaveEncashment ?? 0
    ),
    sec10_13A_hra: nonNeg(src.sec10_13A_hra, prev.sec10_13A_hra ?? 0),
    sec10_other: nonNeg(src.sec10_other, prev.sec10_other ?? 0),
    sec19_entertainmentAllowance: nonNeg(
      src.sec19_entertainmentAllowance,
      prev.sec19_entertainmentAllowance ?? 0
    ),
    sec19_professionalTax:
      src.sec19_professionalTax === null
        ? null
        : src.sec19_professionalTax === undefined
        ? prev.sec19_professionalTax ?? null
        : nonNeg(src.sec19_professionalTax, 0),
    otherIncomeHouseProperty7_a: signedNum(
      src.otherIncomeHouseProperty7_a,
      prev.otherIncomeHouseProperty7_a ?? 0
    ),
    otherIncomeOtherSources7_b: nonNeg(
      src.otherIncomeOtherSources7_b,
      prev.otherIncomeOtherSources7_b ?? 0
    ),
    chap6A_123_licPfPpf: nonNeg(
      src.chap6A_123_licPfPpf,
      prev.chap6A_123_licPfPpf ?? 0
    ),
    chap6A_123_pensionFund: nonNeg(
      src.chap6A_123_pensionFund,
      prev.chap6A_123_pensionFund ?? 0
    ),
    chap6A_124_npsTaxpayer: nonNeg(
      src.chap6A_124_npsTaxpayer,
      prev.chap6A_124_npsTaxpayer ?? 0
    ),
    chap6A_124_npsNotified1B: nonNeg(
      src.chap6A_124_npsNotified1B,
      prev.chap6A_124_npsNotified1B ?? 0
    ),
    chap6A_124_npsEmployer: nonNeg(
      src.chap6A_124_npsEmployer,
      prev.chap6A_124_npsEmployer ?? 0
    ),
    chap6A_126_healthInsurance: nonNeg(
      src.chap6A_126_healthInsurance,
      prev.chap6A_126_healthInsurance ?? 0
    ),
    chap6A_129_higherEduLoan: nonNeg(
      src.chap6A_129_higherEduLoan,
      prev.chap6A_129_higherEduLoan ?? 0
    ),
    chap6A_133_donationsGross: nonNeg(
      src.chap6A_133_donationsGross,
      prev.chap6A_133_donationsGross ?? 0
    ),
    chap6A_133_donationsQualifying: nonNeg(
      src.chap6A_133_donationsQualifying,
      prev.chap6A_133_donationsQualifying ?? 0
    ),
    chap6A_133_donationsDeductible: nonNeg(
      src.chap6A_133_donationsDeductible,
      prev.chap6A_133_donationsDeductible ?? 0
    ),
    chap6A_153_savingsInterest: nonNeg(
      src.chap6A_153_savingsInterest,
      prev.chap6A_153_savingsInterest ?? 0
    ),
    chap6A_otherProvision: nonNeg(
      src.chap6A_otherProvision,
      prev.chap6A_otherProvision ?? 0
    ),
    reliefSec89: nonNeg(src.reliefSec89, prev.reliefSec89 ?? 0),
    monthlyTdsOverrides,
    monthlyAttendanceOverrides,
  };
}

function computeLeaveBalance(db: DatabaseState, employeeId: string): LeaveBalance {
  const emp = db.employees.find((e) => e.id === employeeId);
  const dept = emp
    ? db.departments.find((d) => d.name === emp.department)
    : undefined;
  const effectiveLevel = emp?.level?.trim() || dept?.level?.trim() || '';
  const levelPolicy = effectiveLevel
    ? db.levelLeavePolicies.find(
        (p) => p.level.trim().toLowerCase() === effectiveLevel.toLowerCase()
      )
    : undefined;

  const baseCasual = emp?.leaveOverride
    ? emp.leaveOverride.casualTotal
    : levelPolicy?.casualTotal ?? 12;
  const baseSick = emp?.leaveOverride
    ? emp.leaveOverride.sickTotal
    : levelPolicy?.sickTotal ?? 8;
  const baseEarned = emp?.leaveOverride
    ? emp.leaveOverride.earnedTotal
    : levelPolicy?.earnedTotal ?? 15;

  const approvedLeaves = db.leaveRequests.filter(
    (l) => l.employeeId === employeeId && l.status === 'APPROVED'
  );
  const sumDays = (type: LeaveType) =>
    approvedLeaves
      .filter((l) => l.leaveType === type)
      .reduce((acc, l) => acc + l.days, 0);

  const now = new Date();
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const wfhUsedThisMonth = db.attendance.filter(
    (a) =>
      a.employeeId === employeeId &&
      a.date.startsWith(monthPrefix) &&
      (a.status === 'WFH' || a.isWfh)
  ).length;

  return {
    casualTotal: baseCasual,
    casualUsed: sumDays('CASUAL'),
    sickTotal: baseSick,
    sickUsed: sumDays('SICK'),
    earnedTotal: baseEarned,
    earnedUsed: sumDays('EARNED'),
    wfhUsedThisMonth,
    appliedLevel: emp?.leaveOverride
      ? effectiveLevel
        ? `${effectiveLevel} (Custom)`
        : 'Custom'
      : levelPolicy?.level || effectiveLevel || undefined,
  };
}

function daysBetweenInclusive(startStr: string, endStr: string): number {
  const start = new Date(`${startStr}T00:00:00`);
  const end = new Date(`${endStr}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  const diff = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
  return diff > 0 ? diff : 0;
}

const AVATAR_POOL = [
  '/src/assets/images/avatar_emp_1_1797263256763.jpg',
  '/src/assets/images/avatar_emp_2_1797263258087.jpg',
  '/src/assets/images/avatar_emp_3_1797263257470.jpg',
  '/src/assets/images/avatar_emp_4_1797263257423.jpg',
];

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Block direct static/Vite access to internal database, vault keys, env, or backend files
  app.use((req, res, next) => {
    let rawPath = req.path || '/';
    try {
      rawPath = decodeURIComponent(rawPath);
    } catch {
      res.status(400).end();
      return;
    }
    const cleanPath = rawPath.toLowerCase();
    const isViteDevModule =
      process.env.NODE_ENV !== 'production' &&
      (cleanPath.startsWith('/node_modules/.vite/') ||
        cleanPath.startsWith('/node_modules/vite/dist/client/')) &&
      !cleanPath.includes('..') &&
      !cleanPath.endsWith('.json');

    if (isViteDevModule) {
      next();
      return;
    }

    const blockedPrefixes = [
      '/data',
      '/server',
      '/.env',
      '/.git',
      '/.aistudio',
      '/node_modules',
    ];
    const blockedExact = new Set([
      '/server.ts',
      '/package.json',
      '/package-lock.json',
      '/bun.lock',
      '/tsconfig.json',
      '/vite.config.ts',
      '/vercel.json',
      '/metadata.json',
      '/readme.md',
    ]);
    const hasDotSegment = cleanPath
      .split('/')
      .some((seg) => seg.startsWith('.') && seg !== '.well-known');

    if (
      hasDotSegment ||
      blockedExact.has(cleanPath) ||
      blockedPrefixes.some((p) => cleanPath === p || cleanPath.startsWith(`${p}/`))
    ) {
      res.status(404).end();
      return;
    }
    next();
  });

  // Security headers (frame/cross-origin guards tuned so AI Studio preview iframe remains supported)
  app.use(
    helmet({
      xFrameOptions: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: false,
      crossOriginResourcePolicy: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc:
            process.env.NODE_ENV === 'production'
              ? ["'self'"]
              : ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'https:', 'http://localhost:*', 'http://127.0.0.1:*'],
          connectSrc:
            process.env.NODE_ENV === 'production'
              ? ["'self'"]
              : ["'self'", 'ws:', 'wss:'],
          workerSrc: ["'self'", 'blob:'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'self'", 'https:'],
          upgradeInsecureRequests:
            process.env.NODE_ENV === 'production' ? [] : null,
        },
      },
    })
  );

  app.use((_req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      'geolocation=(self), camera=(), microphone=(), payment=(), usb=()'
    );
    next();
  });

  // Strict origin check & non-wildcard CORS on API endpoints
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');

    const origin = req.headers.origin;
    if (!origin) {
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
      return;
    }

    const allowedOrigins = new Set<string>([
      `http://localhost:${PORT}`,
      `http://127.0.0.1:${PORT}`,
    ]);
    if (process.env.APP_URL?.trim()) {
      try {
        allowedOrigins.add(new URL(process.env.APP_URL.trim()).origin);
      } catch {
        // ignore invalid APP_URL
      }
    }
    for (const vercelHost of [
      process.env.VERCEL_URL,
      process.env.VERCEL_BRANCH_URL,
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
    ]) {
      const cleanHost = vercelHost?.trim();
      if (cleanHost) {
        allowedOrigins.add(`https://${cleanHost}`);
      }
    }
    const reqHost = req.get('x-forwarded-host')?.split(',')[0]?.trim() || req.get('host');
    if (reqHost) {
      allowedOrigins.add(`https://${reqHost}`);
      allowedOrigins.add(`http://${reqHost}`);
    }

    if (!allowedOrigins.has(origin)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down and try again.' },
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many sign-in attempts. Please try again in 15 minutes.' },
  });
  const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Company registration rate limit reached. Please try again later.' },
  });
  const verifyLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Verification limit reached. Please wait a few minutes.' },
  });
  const adminSecretLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Rate limit exceeded for sensitive credential actions.' },
  });
  const adminForgotLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      error: 'Too many password reset requests. Please try again in 15 minutes.',
    },
  });

  const sha256Hex = (value: string) =>
    crypto.createHash('sha256').update(value, 'utf-8').digest('hex');
  const timingSafeHexEqual = (a: string, b: string) => {
    const bufA = Buffer.from(a, 'hex');
    const bufB = Buffer.from(b, 'hex');
    return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
  };
  const hashAdminResetCode = (companyId: string, userId: string, code: string) =>
    crypto
      .createHmac('sha256', getSessionSecret())
      .update(`${companyId}:${userId}:${code}`)
      .digest('hex');

  app.use(express.json({ limit: '1mb' }));
  app.use('/api', apiLimiter);

  app.get('/api/health', async (_req, res) => {
    const health = await checkDatabaseHealth();
    res.status(health.ok ? 200 : 503).json(health);
  });

  // Sync latest multi-company state from PostgreSQL and flush writes before sending response
  app.use('/api', async (_req, res, next) => {
    if (!isPostgresConfigured()) {
      next();
      return;
    }
    try {
      await syncStoreFromPostgres();
    } catch (err) {
      console.error('Database sync failed:', err);
      res.status(503).json({
        error:
          'Database is temporarily unavailable. Please verify DATABASE_URL and try again.',
      });
      return;
    }

    runWithDbContext(() => {
      const ctx = getDbRequestContext()!;
      const origJson = res.json.bind(res);
      const origSend = res.send.bind(res);
      const origEnd = res.end.bind(res);

      const handleFlushError = (err: unknown) => {
        const pgErr = err as { code?: string };
        console.error('Database write failed:', pgErr?.code || err);
        if (res.headersSent) {
          origEnd();
          return;
        }
        if (pgErr?.code === '23505') {
          res.status(409);
          origJson({ error: 'That company code is already registered.' });
          return;
        }
        res.status(500);
        origJson({ error: 'Could not save changes to the database. Please try again.' });
      };

      res.json = ((body?: unknown) => {
        if (ctx.dirtyCompanyIds.size > 0 && !ctx.flushed) {
          void flushDirtyCompanies(ctx)
            .then(() => origJson(body))
            .catch(handleFlushError);
          return res;
        }
        return origJson(body);
      }) as Response['json'];

      res.send = ((body?: unknown) => {
        if (ctx.dirtyCompanyIds.size > 0 && !ctx.flushed) {
          void flushDirtyCompanies(ctx)
            .then(() => origSend(body))
            .catch(handleFlushError);
          return res;
        }
        return origSend(body);
      }) as Response['send'];

      res.end = ((...args: Parameters<Response['end']>) => {
        if (ctx.dirtyCompanyIds.size > 0 && !ctx.flushed) {
          void flushDirtyCompanies(ctx)
            .then(() => origEnd(...args))
            .catch(handleFlushError);
          return res;
        }
        return origEnd(...args);
      }) as Response['end'];

      next();
    });
  });

  app.use('/api/admin', hideNonAdminRoutes);

  // Bootstrap status for first-run admin setup + public list of registered companies
  app.get('/api/auth/bootstrap-status', (_req, res) => {
    const store = getStore();
    const db = store.companies[0];
    const adminUser = db.employees.find((e) => e.employeeCode === 'ADMIN-001');
    const hasEnvAdminPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
    const needsAdminSetup =
      !hasEnvAdminPasscode && (!adminUser || !adminUser.passwordHash);
    res.json({
      needsAdminSetup,
      hasEnvAdminPasscode,
      smtpConfigured: isSmtpConfigured(),
      companyName: db.settings.companyName,
      headquartersName: db.settings.headquartersName,
      companies: store.companies.map((c) => ({
        id: c.id,
        companyCode: c.companyCode,
        companyName: c.settings.companyName,
        headquartersName: c.settings.headquartersName,
      })),
    });
  });

  // Register a brand-new company workspace on the shared MyHR platform
  app.post('/api/companies/register', registerLimiter, (req, res) => {
    const {
      companyCode,
      companyName,
      headquartersName,
      address,
      adminName,
      adminEmail,
      adminPassword,
      latitude,
      longitude,
    } = req.body as {
      companyCode?: string;
      companyName?: string;
      headquartersName?: string;
      address?: string;
      adminName?: string;
      adminEmail?: string;
      adminPassword?: string;
      latitude?: number;
      longitude?: number;
    };

    if (
      !companyCode?.trim() ||
      !/^[A-Za-z0-9_-]{2,16}$/.test(companyCode.trim())
    ) {
      res.status(400).json({
        error: 'Company code must be 2–16 letters or numbers (e.g. ACME, NOVA).',
      });
      return;
    }
    if (!companyName?.trim() || !adminName?.trim() || !adminEmail?.trim()) {
      res.status(400).json({
        error: 'Company name, administrator name, and work email are required.',
      });
      return;
    }
    if (!WORK_EMAIL_REGEX.test(adminEmail.trim())) {
      res.status(400).json({
        error: 'Please enter a valid administrator work email address.',
      });
      return;
    }
    const pwdError = validateNewPassword(adminPassword);
    if (pwdError) {
      res.status(400).json({ error: pwdError });
      return;
    }

    if (findCompanyExact(companyCode.trim())) {
      res.status(409).json({
        error: `Company code ${companyCode.trim().toUpperCase()} is already registered.`,
      });
      return;
    }

    const safeCoords = isValidLatLng(latitude, longitude)
      ? { latitude, longitude }
      : {};

    const workspace = createNewCompanyWorkspace({
      companyCode: companyCode.trim(),
      companyName: companyName.trim(),
      headquartersName: headquartersName?.trim() || `${companyName.trim()} HQ`,
      address: address?.trim() || 'Corporate Headquarters',
      adminName: adminName.trim(),
      adminEmail: adminEmail.trim(),
      adminPassword: adminPassword!.trim(),
      ...safeCoords,
    });

    const adminUser = workspace.employees[0];
    const token = signToken({
      uid: adminUser.id,
      cid: workspace.id,
      role: adminUser.role,
      tv: adminUser.tokenVersion ?? 1,
      exp: Date.now() + TOKEN_TTL_MS,
    });

    const store = getStore();
    res.status(201).json({
      token,
      user: toPrivateEmployee(workspace, adminUser, true),
      settings: workspace.settings,
      companies: store.companies.map((c) => ({
        id: c.id,
        companyCode: c.companyCode,
        companyName: c.settings.companyName,
        headquartersName: c.settings.headquartersName,
      })),
    });
  });

  // One-time atomic first-run admin claim
  app.post('/api/auth/claim-admin', authLimiter, (req, res) => {
    const db = getDb();
    const hasEnvAdminPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
    const adminUser = db.employees.find((e) => e.employeeCode === 'ADMIN-001');

    if (hasEnvAdminPasscode || (adminUser && adminUser.passwordHash)) {
      res.status(409).json({
        error: 'Administrator credentials are already configured.',
      });
      return;
    }

    const {
      password,
      companyName,
      headquartersName,
      latitude,
      longitude,
      applyToStarterRoster,
    } = req.body as {
      password?: string;
      companyName?: string;
      headquartersName?: string;
      latitude?: number;
      longitude?: number;
      applyToStarterRoster?: boolean;
    };

    const pwdError = validateNewPassword(password);
    if (pwdError) {
      res.status(400).json({ error: pwdError });
      return;
    }

    if (!adminUser) {
      res.status(500).json({ error: 'Default administrator profile missing.' });
      return;
    }

    const trimmedPwd = password!.trim();
    const chosenHash = hashPassword(trimmedPwd);
    adminUser.passwordHash = chosenHash;
    adminUser.passwordVault = encryptPasswordVault(trimmedPwd);
    adminUser.tokenVersion = (adminUser.tokenVersion ?? 1) + 1;

    if (applyToStarterRoster) {
      for (const emp of db.employees) {
        if (!emp.passwordHash) {
          emp.passwordHash = hashPassword(trimmedPwd);
          emp.passwordVault = encryptPasswordVault(trimmedPwd);
        }
      }
    }

    if (typeof companyName === 'string' && companyName.trim().length > 1) {
      db.settings.companyName = companyName.trim().slice(0, 80);
    }
    if (typeof headquartersName === 'string' && headquartersName.trim().length > 1) {
      db.settings.headquartersName = headquartersName.trim().slice(0, 80);
    }
    if (isValidLatLng(latitude, longitude)) {
      db.settings.latitude = Number(latitude);
      db.settings.longitude = Number(longitude);
    }

    saveDb(db);

    const token = signToken({
      uid: adminUser.id,
      cid: db.id,
      role: adminUser.role,
      tv: adminUser.tokenVersion ?? 1,
      exp: Date.now() + TOKEN_TTL_MS,
    });

    res.json({
      token,
      user: toPrivateEmployee(db, adminUser, true),
      settings: db.settings,
    });
  });

  // ID + Password login (scoped by Company Code)
  app.post('/api/auth/login', authLimiter, (req, res) => {
    const { companyCode, employeeCode, password } = req.body as {
      companyCode?: string;
      employeeCode?: string;
      password?: string;
    };

    if (
      typeof employeeCode !== 'string' ||
      typeof password !== 'string' ||
      !employeeCode.trim() ||
      !password
    ) {
      res.status(400).json({ error: 'Employee ID and password are required.' });
      return;
    }

    const db = companyCode?.trim()
      ? findCompanyExact(companyCode.trim())
      : getDb();

    if (!db) {
      res.status(401).json({
        error: 'Invalid company code, Employee ID, or password.',
      });
      return;
    }

    const normalizedCode = employeeCode.trim().toUpperCase();
    const user = db.employees.find(
      (e) => e.employeeCode.toUpperCase() === normalizedCode
    );

    if (!user || user.status !== 'ACTIVE') {
      res.status(401).json({ error: 'Invalid company code, Employee ID, or password.' });
      return;
    }

    let valid = false;
    const envAdminPass = process.env.ADMIN_PASSCODE?.trim();
    if (
      db.companyCode === 'MYHR' &&
      user.employeeCode === 'ADMIN-001' &&
      envAdminPass
    ) {
      const a = Buffer.from(password, 'utf-8');
      const b = Buffer.from(envAdminPass, 'utf-8');
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (user.passwordHash) {
      valid = verifyPassword(password, user.passwordHash);
      if (!valid) {
        const trimmedPassword = password.trim();
        if (trimmedPassword && trimmedPassword !== password) {
          valid = verifyPassword(trimmedPassword, user.passwordHash);
        }
      }
    }

    if (!valid) {
      res.status(401).json({
        error: 'Invalid company code, Employee ID, or password.',
      });
      return;
    }

    const token = signToken({
      uid: user.id,
      cid: db.id,
      role: user.role,
      tv: user.tokenVersion ?? 1,
      exp: Date.now() + TOKEN_TTL_MS,
    });

    res.json({
      token,
      user: toPrivateEmployee(db, user, true),
      settings: db.settings,
    });
  });

  // ADMIN-ONLY Forgot Password: Step 1 — Send 6-digit verification code via SMTP
  app.post(
    '/api/auth/admin-forgot-password/request',
    adminForgotLimiter,
    async (req, res) => {
      if (!isSmtpConfigured()) {
        res.status(503).json({
          error:
            'Email delivery (SMTP) is not configured on this server yet. Please configure SMTP_HOST, SMTP_USER, and SMTP_PASS to send Admin password reset codes.',
        });
        return;
      }

      const { companyCode, employeeCode, adminEmail } = req.body as {
        companyCode?: unknown;
        employeeCode?: unknown;
        adminEmail?: unknown;
      };

      if (
        typeof companyCode !== 'string' ||
        typeof employeeCode !== 'string' ||
        typeof adminEmail !== 'string' ||
        !companyCode.trim() ||
        !employeeCode.trim() ||
        !WORK_EMAIL_REGEX.test(adminEmail.trim())
      ) {
        res.status(400).json({
          error:
            'Company code, Administrator ID, and a valid registered Admin email are required.',
        });
        return;
      }

      const genericResponse = {
        ok: true,
        message:
          'If the details match an active Administrator account, a 6-digit verification code has been sent to the registered Admin email.',
      };

      const db = findCompanyExact(companyCode.trim());
      if (!db) {
        res.json(genericResponse);
        return;
      }

      const normalizedCode = employeeCode.trim().toUpperCase();
      const user = db.employees.find(
        (e) =>
          e.employeeCode.toUpperCase() === normalizedCode &&
          e.status === 'ACTIVE' &&
          e.role === 'ADMIN'
      );

      if (!user) {
        res.json(genericResponse);
        return;
      }

      const isEnvManagedAdmin =
        db.companyCode === 'MYHR' &&
        user.employeeCode === 'ADMIN-001' &&
        Boolean(process.env.ADMIN_PASSCODE?.trim());
      if (isEnvManagedAdmin) {
        res.json(genericResponse);
        return;
      }

      const emailMatches = timingSafeHexEqual(
        sha256Hex(user.email.trim().toLowerCase()),
        sha256Hex(adminEmail.trim().toLowerCase())
      );
      if (!emailMatches) {
        res.json(genericResponse);
        return;
      }

      const resetCode = crypto.randomInt(100000, 1000000).toString();
      const key = `${db.id}:${user.id}`;
      await setAdminResetRecord(key, {
        codeHash: hashAdminResetCode(db.id, user.id, resetCode),
        expiresAt: Date.now() + 10 * 60 * 1000,
        attempts: 0,
      });

      const sent = await dispatchAdminPasswordResetCode({
        recipientEmail: user.email,
        fullName: user.fullName,
        companyName: db.settings.companyName,
        companyCode: db.companyCode,
        employeeCode: user.employeeCode,
        resetCode,
        portalUrl: resolveSafePortalUrl(req),
      });

      if (!sent) {
        await deleteAdminResetRecord(key);
        res.status(502).json({
          error:
            'Could not deliver verification email right now. Please verify server SMTP settings and try again.',
        });
        return;
      }

      res.json(genericResponse);
    }
  );

  // ADMIN-ONLY Forgot Password: Step 2 — Verify OTP and reset Admin password
  app.post(
    '/api/auth/admin-forgot-password/confirm',
    adminForgotLimiter,
    async (req, res) => {
      const { companyCode, employeeCode, adminEmail, resetCode, newPassword } =
        req.body as {
          companyCode?: unknown;
          employeeCode?: unknown;
          adminEmail?: unknown;
          resetCode?: unknown;
          newPassword?: unknown;
        };

      if (
        typeof companyCode !== 'string' ||
        typeof employeeCode !== 'string' ||
        typeof adminEmail !== 'string' ||
        typeof resetCode !== 'string' ||
        !companyCode.trim() ||
        !employeeCode.trim() ||
        !WORK_EMAIL_REGEX.test(adminEmail.trim()) ||
        !/^\d{6}$/.test(resetCode.trim())
      ) {
        res.status(400).json({
          error:
            'Company code, Admin ID, registered email, and 6-digit verification code are required.',
        });
        return;
      }

      const pwdError = validateNewPassword(newPassword);
      if (pwdError) {
        res.status(400).json({ error: pwdError });
        return;
      }

      const invalidError = 'Invalid or expired verification code.';
      const db = findCompanyExact(companyCode.trim());
      if (!db) {
        res.status(400).json({ error: invalidError });
        return;
      }

      const normalizedCode = employeeCode.trim().toUpperCase();
      const idx = db.employees.findIndex(
        (e) =>
          e.employeeCode.toUpperCase() === normalizedCode &&
          e.status === 'ACTIVE' &&
          e.role === 'ADMIN'
      );
      if (idx === -1) {
        res.status(400).json({ error: invalidError });
        return;
      }

      const user = db.employees[idx];
      const isEnvManagedAdmin =
        db.companyCode === 'MYHR' &&
        user.employeeCode === 'ADMIN-001' &&
        Boolean(process.env.ADMIN_PASSCODE?.trim());
      if (isEnvManagedAdmin) {
        res.status(400).json({
          error:
            'This Administrator account uses a server-side ADMIN_PASSCODE secret. Update it in server environment settings.',
        });
        return;
      }

      const emailMatches = timingSafeHexEqual(
        sha256Hex(user.email.trim().toLowerCase()),
        sha256Hex(adminEmail.trim().toLowerCase())
      );
      if (!emailMatches) {
        res.status(400).json({ error: invalidError });
        return;
      }

      const key = `${db.id}:${user.id}`;
      const entry = await getAdminResetRecord(key);
      if (!entry || Date.now() > entry.expiresAt) {
        await deleteAdminResetRecord(key);
        res.status(400).json({ error: invalidError });
        return;
      }

      entry.attempts += 1;
      if (entry.attempts > 5) {
        await deleteAdminResetRecord(key);
        res.status(429).json({
          error:
            'Too many invalid verification attempts. Please request a new reset code.',
        });
        return;
      }

      const candidateHash = hashAdminResetCode(db.id, user.id, resetCode.trim());
      if (!timingSafeHexEqual(candidateHash, entry.codeHash)) {
        await setAdminResetRecord(key, entry);
        res.status(400).json({ error: invalidError });
        return;
      }

      await deleteAdminResetRecord(key);
      const trimmedNewPwd = (newPassword as string).trim();
      db.employees[idx].passwordHash = hashPassword(trimmedNewPwd);
      db.employees[idx].passwordVault = encryptPasswordVault(trimmedNewPwd);
      db.employees[idx].tokenVersion = (db.employees[idx].tokenVersion ?? 1) + 1;
      saveDb(db);

      res.json({
        ok: true,
        message:
          'Administrator password reset successfully. You can now sign in with your new password.',
      });
    }
  );

  // Server-side sign-out revoking active session tokens for this user
  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const idx = db.employees.findIndex((e) => e.id === req.currentUser!.id);
    if (idx !== -1) {
      db.employees[idx].tokenVersion = (db.employees[idx].tokenVersion ?? 1) + 1;
      saveDb(db);
    }
    res.json({ ok: true });
  });

  // Authenticated session info
  app.get('/api/me', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const todayStr = getLocalDateStr();
    const todayAttendance =
      db.attendance.find(
        (a) => a.employeeId === user.id && a.date === todayStr
      ) || null;
    const isWfhAllowedToday = isWfhAllowedForDate(db, user, todayStr);

    res.json({
      user: toPrivateEmployee(db, user, true),
      settings: db.settings,
      leaveBalance: computeLeaveBalance(db, user.id),
      todayAttendance,
      isWfhAllowedToday,
    });
  });

  // Update "Details Shared With Company" (Official email, joining phone, PAN, Aadhaar & UAN are strictly immutable)
  const handleUpdateSharedDetails = (req: AuthedRequest, res: Response) => {
    const db = req.company!;
    const currentUser = req.currentUser!;
    const idx = db.employees.findIndex((e) => e.id === currentUser.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Employee record not found.' });
      return;
    }

    const existing = db.employees[idx];
    const body = req.body as {
      personalEmail?: unknown;
      officeBranch?: unknown;
      address?: unknown;
      bloodGroup?: unknown;
      gender?: unknown;
      nationality?: unknown;
      avatarUrl?: unknown;
      emergencyContactName?: unknown;
      emergencyContactPhone?: unknown;
    };

    const lockedSet = new Set(existing.editedSharedFields || []);
    const nextTracked = new Set(lockedSet);

    if (
      typeof body.personalEmail === 'string' &&
      body.personalEmail.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.personalEmail.trim())
    ) {
      res.status(400).json({ error: 'Please enter a valid personal email address.' });
      return;
    }

    let nextBranch = existing.officeBranch;
    if (typeof body.officeBranch === 'string' && body.officeBranch.trim()) {
      const candidateBranch = body.officeBranch.trim().slice(0, 100);
      const validBranch = db.branches.some(
        (b) => b.name.trim().toLowerCase() === candidateBranch.toLowerCase()
      );
      if (!validBranch) {
        res.status(400).json({ error: 'Selected office branch does not exist.' });
        return;
      }
      nextBranch = candidateBranch;
    }

    const nextGender =
      body.gender === ''
        ? undefined
        : parseGender(body.gender) ?? existing.gender;

    let nextAvatarUrl = existing.avatarUrl;
    if (body.avatarUrl !== undefined) {
      const checked = sanitizeAvatarUrl(body.avatarUrl, nextGender);
      if (!checked.ok) {
        res.status(400).json({ error: checked.error });
        return;
      }
      nextAvatarUrl = checked.value;
    } else if (
      nextGender &&
      (!existing.avatarUrl || existing.avatarUrl.startsWith('emoji:'))
    ) {
      nextAvatarUrl = genderPlaceholderAvatar(nextGender);
    }

    const nextPersonalEmail =
      typeof body.personalEmail === 'string'
        ? body.personalEmail.trim().slice(0, 120)
        : existing.personalEmail;
    const nextAddress =
      typeof body.address === 'string'
        ? body.address.trim().slice(0, 200)
        : existing.address;
    const nextBloodGroup =
      typeof body.bloodGroup === 'string'
        ? body.bloodGroup.trim().slice(0, 10)
        : existing.bloodGroup;
    const nextNationality =
      typeof body.nationality === 'string'
        ? body.nationality.trim().slice(0, 60)
        : existing.nationality;
    const nextEmergencyName =
      typeof body.emergencyContactName === 'string'
        ? body.emergencyContactName.trim().slice(0, 80)
        : existing.emergencyContactName;
    const nextEmergencyPhone =
      typeof body.emergencyContactPhone === 'string'
        ? body.emergencyContactPhone.trim().slice(0, 30)
        : existing.emergencyContactPhone;

    const fieldChanges: Array<[string, unknown, unknown]> = [
      ['personalEmail', existing.personalEmail, nextPersonalEmail],
      ['officeBranch', existing.officeBranch, nextBranch],
      ['address', existing.address, nextAddress],
      ['bloodGroup', existing.bloodGroup, nextBloodGroup],
      ['gender', existing.gender, nextGender],
      ['nationality', existing.nationality, nextNationality],
      ['avatarUrl', existing.avatarUrl, nextAvatarUrl],
      ['emergencyContactName', existing.emergencyContactName, nextEmergencyName],
      ['emergencyContactPhone', existing.emergencyContactPhone, nextEmergencyPhone],
    ];

    for (const [key, prevVal, newVal] of fieldChanges) {
      if ((prevVal ?? '') !== (newVal ?? '')) {
        if (lockedSet.has(key)) {
          res.status(403).json({
            error:
              'This profile field is locked after your first update. Contact an Administrator to edit it.',
          });
          return;
        }
        nextTracked.add(key);
      }
    }

    const updated: StoredEmployee = {
      ...existing,
      // Strictly locked fields: email, phone, panNumber, aadhaarNumber, salary.uanNumber
      email: existing.email,
      phone: existing.phone,
      panNumber: existing.panNumber,
      aadhaarNumber: existing.aadhaarNumber,
      salary: existing.salary,
      avatarUrl: nextAvatarUrl,
      ...(nextGender ? { gender: nextGender } : { gender: undefined }),
      nationality: nextNationality,
      personalEmail: nextPersonalEmail,
      officeBranch: nextBranch,
      address: nextAddress,
      bloodGroup: nextBloodGroup,
      emergencyContactName: nextEmergencyName,
      emergencyContactPhone: nextEmergencyPhone,
      editedSharedFields: Array.from(nextTracked),
    };

    db.employees[idx] = updated;
    saveDb(db);
    res.json({ employee: toPrivateEmployee(db, updated, true) });
  };

  app.put('/api/me/shared-details', requireAuth, handleUpdateSharedDetails);
  app.post('/api/me/shared-details', requireAuth, handleUpdateSharedDetails);
  app.patch('/api/me/shared-details', requireAuth, handleUpdateSharedDetails);

  // Dashboard snapshot
  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const todayStr = getLocalDateStr();
    const publicTeam = db.employees
      .filter((e) => e.status === 'ACTIVE')
      .map((e) => toPublicEmployee(db, e));

    const counts = {
      totalActive: publicTeam.length,
      inOffice: publicTeam.filter((e) => e.todayStatus === 'IN_OFFICE').length,
      wfh: publicTeam.filter((e) => e.todayStatus === 'WFH').length,
      onLeave: publicTeam.filter((e) => e.todayStatus === 'ON_LEAVE').length,
      notInYet: publicTeam.filter((e) => e.todayStatus === 'NOT_IN_YET').length,
      checkedOut: publicTeam.filter((e) => e.todayStatus === 'CHECKED_OUT').length,
    };

    const canReview = user.role === 'ADMIN' || user.role === 'HR';
    const pendingLeavesCount = canReview
      ? db.leaveRequests.filter((l) => l.status === 'PENDING').length
      : db.leaveRequests.filter(
          (l) => l.employeeId === user.id && l.status === 'PENDING'
        ).length;
    const pendingWfhCount = canReview
      ? db.wfhRequests.filter((w) => w.status === 'PENDING').length
      : db.wfhRequests.filter(
          (w) => w.employeeId === user.id && w.status === 'PENDING'
        ).length;

    const pendingHelpdeskCount = canReview
      ? db.tickets.filter((t) => t.status !== 'RESOLVED').length
      : db.tickets.filter(
          (t) => t.employeeId === user.id && t.status !== 'RESOLVED'
        ).length;
    const pendingRecruitmentCount = canReview
      ? db.candidates.filter(
          (c) => c.stage !== 'HIRED' && c.stage !== 'REJECTED'
        ).length
      : 0;

    const upcomingHolidays = db.holidays
      .filter((h) => h.date >= todayStr)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 4);

    res.json({
      counts,
      pendingLeavesCount,
      pendingWfhCount,
      pendingHelpdeskCount,
      pendingRecruitmentCount,
      announcements: db.announcements.slice(0, 6),
      upcomingHolidays,
      teamSnapshot: publicTeam,
    });
  });

  // Public employee directory (NEVER returns salary, bank, PAN, UAN, or passwordHash)
  app.get('/api/employees', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const list = db.employees.map((e) => toPublicEmployee(db, e));
    res.json({ employees: list });
  });

  // Individual employee details: full private+salary ONLY for self or Admin; otherwise public only
  app.get('/api/employees/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const target = db.employees.find((e) => e.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }
    const requester = req.currentUser!;
    const canSeePrivate =
      requester.id === target.id || requester.role === 'ADMIN';
    if (canSeePrivate) {
      res.json({ employee: toPrivateEmployee(db, target, true), isPrivateView: true });
      return;
    }
    res.json({ employee: toPublicEmployee(db, target), isPrivateView: false });
  });

  // Payroll & Standard Income Tax Computation Statement (Self or Admin/HR)
  app.get('/api/payroll/statement', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const requester = req.currentUser!;
    const requestedId =
      typeof req.query.employeeId === 'string' && req.query.employeeId.trim()
        ? req.query.employeeId.trim()
        : requester.id;

    if (
      requestedId !== requester.id &&
      requester.role !== 'ADMIN' &&
      requester.role !== 'HR'
    ) {
      res.status(403).json({
        error: 'Access denied. You may only view your own salary & tax statement.',
      });
      return;
    }

    const target = db.employees.find((e) => e.id === requestedId);
    if (!target) {
      res.status(404).json({ error: 'Employee not found.' });
      return;
    }

    const now = new Date();
    const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const slipMonth =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month.trim())
        ? req.query.month.trim()
        : defaultMonth;

    const statement = computePayrollAndTaxStatement({
      employee: target,
      slipMonth,
      attendance: db.attendance,
      leaves: db.leaveRequests,
    });

    if (!statement) {
      res.status(404).json({ error: 'Payroll structure has not been assigned yet.' });
      return;
    }

    res.json({
      employee: toPrivateEmployee(db, target, true),
      statement,
    });
  });

  // ADMIN-ONLY: Update Employee Tax Computation Profile & Payroll Variables
  app.put(
    '/api/admin/employees/:id/tax-profile',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.employees.findIndex((e) => e.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }

      const existing = db.employees[idx];
      const body = req.body as {
        taxProfile?: unknown;
        salaryUpdates?: Partial<StoredEmployee['salary']>;
        month?: string;
      };

      const nextTaxProfile = sanitizeTaxProfile(
        body.taxProfile ?? req.body,
        existing.salary.taxProfile
      );

      const sUp = body.salaryUpdates || {};
      const nonNegSal = (val: unknown, fallback: number) => {
        if (val === undefined) return fallback;
        const n = Number(val);
        return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fallback;
      };

      const updated: StoredEmployee = {
        ...existing,
        salary: {
          ...existing.salary,
          basic: nonNegSal(sUp.basic, existing.salary.basic),
          hra: nonNegSal(sUp.hra, existing.salary.hra),
          medicalAllowance: nonNegSal(
            sUp.medicalAllowance,
            existing.salary.medicalAllowance ?? 0
          ),
          conveyance: nonNegSal(sUp.conveyance, existing.salary.conveyance),
          specialAllowance: nonNegSal(
            sUp.specialAllowance,
            existing.salary.specialAllowance
          ),
          overtimeAllowance: nonNegSal(
            sUp.overtimeAllowance,
            existing.salary.overtimeAllowance ?? 0
          ),
          internetAllowance: nonNegSal(
            sUp.internetAllowance,
            existing.salary.internetAllowance ?? 0
          ),
          pfDeduction: nonNegSal(sUp.pfDeduction, existing.salary.pfDeduction),
          professionalTax: nonNegSal(
            sUp.professionalTax,
            existing.salary.professionalTax
          ),
          tds: nonNegSal(sUp.tds, existing.salary.tds),
          medicalInsuranceDeduction: nonNegSal(
            sUp.medicalInsuranceDeduction,
            existing.salary.medicalInsuranceDeduction ?? 0
          ),
          otherDeduction: nonNegSal(
            sUp.otherDeduction,
            existing.salary.otherDeduction ?? 0
          ),
          otherDeductionNote:
            typeof sUp.otherDeductionNote === 'string'
              ? sUp.otherDeductionNote.trim().slice(0, 80)
              : existing.salary.otherDeductionNote ?? '',
          taxProfile: nextTaxProfile,
        },
      };

      db.employees[idx] = updated;
      saveDb(db);

      const now = new Date();
      const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const slipMonth =
        typeof body.month === 'string' && /^\d{4}-\d{2}$/.test(body.month.trim())
          ? body.month.trim()
          : defaultMonth;

      const statement = computePayrollAndTaxStatement({
        employee: updated,
        slipMonth,
        attendance: db.attendance,
        leaves: db.leaveRequests,
      });

      res.json({
        employee: toPrivateEmployee(db, updated, true),
        statement,
      });
    }
  );

  // Attendance Check-In (enforces 20-150m geofence unless WFH exempt/approved)
  app.post('/api/attendance/check-in', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const todayStr = getLocalDateStr();
    const nowTime = getTimeStr();

    const existing = db.attendance.find(
      (a) => a.employeeId === user.id && a.date === todayStr
    );
    if (existing && existing.checkInTime) {
      res.status(400).json({ error: 'You have already checked in today.' });
      return;
    }

    const wfhAllowed = isWfhAllowedForDate(db, user, todayStr);
    const { latitude, longitude } = req.body as {
      latitude?: number;
      longitude?: number;
    };

    let distanceMeters: number | null = null;
    if (!wfhAllowed) {
      if (!isValidLatLng(latitude, longitude)) {
        res.status(400).json({
          error:
            'Valid GPS coordinates are required to verify you are inside the office premises.',
        });
        return;
      }

      distanceMeters = haversineMeters(
        Number(latitude),
        Number(longitude),
        db.settings.latitude,
        db.settings.longitude
      );

      if (distanceMeters > db.settings.radiusMeters) {
        res.status(403).json({
          error: `Check-in blocked: you are ${distanceMeters}m away from ${db.settings.headquartersName} (allowed circle: ${db.settings.radiusMeters}m).`,
          distanceMeters,
          radiusMeters: db.settings.radiusMeters,
        });
        return;
      }
    }

    const nowMins = parseTimeMinutes(nowTime);
    const cutoffMins = parseTimeMinutes(db.settings.lateCutoffTime);
    const lateMinutes = nowMins > cutoffMins ? nowMins - cutoffMins : 0;

    const status = wfhAllowed
      ? 'WFH'
      : lateMinutes > 0
      ? 'LATE'
      : 'PRESENT';

    const notes = wfhAllowed
      ? 'Checked in via Work From Home (geofence waived)'
      : lateMinutes > 0
      ? `Late login by ${lateMinutes} min (cutoff ${db.settings.lateCutoffTime})`
      : `In-office verified (${distanceMeters}m from HQ)`;

    const record = {
      id: existing ? existing.id : `att_${user.id}_${todayStr}`,
      employeeId: user.id,
      date: todayStr,
      checkInTime: nowTime,
      checkOutTime: null,
      status,
      checkInLat: typeof latitude === 'number' ? latitude : null,
      checkInLng: typeof longitude === 'number' ? longitude : null,
      distanceMeters,
      isWfh: wfhAllowed,
      lateMinutes,
      workHours: 0,
      notes,
    } as const;

    if (existing) {
      const idx = db.attendance.findIndex((a) => a.id === existing.id);
      db.attendance[idx] = { ...record };
    } else {
      db.attendance.push({ ...record });
    }
    saveDb(db);

    res.json({
      record,
      message: wfhAllowed
        ? `Checked in remotely at ${nowTime}`
        : lateMinutes > 0
        ? `Checked in at ${nowTime} (Late by ${lateMinutes}m)`
        : `Checked in at ${nowTime} (${distanceMeters}m from HQ)`,
    });
  });

  // Attendance Check-Out (enforces 20-150m geofence unless WFH exempt/approved)
  app.post('/api/attendance/check-out', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const todayStr = getLocalDateStr();
    const nowTime = getTimeStr();

    const idx = db.attendance.findIndex(
      (a) => a.employeeId === user.id && a.date === todayStr
    );
    if (idx === -1 || !db.attendance[idx].checkInTime) {
      res.status(400).json({ error: 'No active check-in found for today.' });
      return;
    }
    if (db.attendance[idx].checkOutTime) {
      res.status(400).json({ error: 'You have already checked out today.' });
      return;
    }

    const wfhAllowed =
      db.attendance[idx].isWfh || isWfhAllowedForDate(db, user, todayStr);

    const { latitude, longitude } = req.body as {
      latitude?: number;
      longitude?: number;
    };

    if (!wfhAllowed) {
      if (!isValidLatLng(latitude, longitude)) {
        res.status(400).json({
          error:
            'Valid GPS coordinates are required to verify you are inside the office premises for check-out.',
        });
        return;
      }
      const dist = haversineMeters(
        Number(latitude),
        Number(longitude),
        db.settings.latitude,
        db.settings.longitude
      );
      if (dist > db.settings.radiusMeters) {
        res.status(403).json({
          error: `Check-out blocked: you are ${dist}m away from ${db.settings.headquartersName} (allowed circle: ${db.settings.radiusMeters}m).`,
          distanceMeters: dist,
          radiusMeters: db.settings.radiusMeters,
        });
        return;
      }
    }

    const inMins = parseTimeMinutes(db.attendance[idx].checkInTime!);
    const outMins = parseTimeMinutes(nowTime);
    const workHours = Math.max(0, Number(((outMins - inMins) / 60).toFixed(1)));

    db.attendance[idx] = {
      ...db.attendance[idx],
      checkOutTime: nowTime,
      workHours,
    };
    saveDb(db);

    res.json({
      record: db.attendance[idx],
      message: `Checked out at ${nowTime} (${workHours} hrs logged)`,
    });
  });

  // Attendance history
  app.get('/api/attendance', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const monthParam =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : getLocalDateStr().slice(0, 7);

    const canSeeAll = user.role === 'ADMIN' || user.role === 'HR';
    const requestedEmpId =
      typeof req.query.employeeId === 'string' ? req.query.employeeId : user.id;

    if (!canSeeAll && requestedEmpId !== user.id) {
      res.status(403).json({ error: 'Cannot view another employee attendance.' });
      return;
    }

    const records = db.attendance.filter((a) => {
      if (!a.date.startsWith(monthParam)) return false;
      if (requestedEmpId === 'ALL' && canSeeAll) return true;
      return a.employeeId === requestedEmpId;
    });

    res.json({ month: monthParam, records });
  });

  // Excel Monthly Attendance Export (Red = Absent, Yellow = Late Login)
  app.get(
    '/api/attendance/export',
    requireAuth,
    requireHrOrAdmin,
    async (req: AuthedRequest, res) => {
      try {
        const db = req.company!;
        const monthParam =
          typeof req.query.month === 'string' &&
          /^\d{4}-\d{2}$/.test(req.query.month)
            ? req.query.month
            : getLocalDateStr().slice(0, 7);
        const [yStr, mStr] = monthParam.split('-');
        const year = Number(yStr);
        const month = Number(mStr);

        const buffer = await generateMonthlyAttendanceWorkbook(db, year, month);
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="MyHR_Attendance_${monthParam}.xlsx"`
        );
        res.send(buffer);
      } catch {
        console.error('Excel export failed.');
        res.status(500).json({ error: 'Failed to generate Excel sheet.' });
      }
    }
  );

  // Leave Requests
  app.get('/api/leaves', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const canSeeAll = user.role === 'ADMIN' || user.role === 'HR';
    const leaves = canSeeAll
      ? db.leaveRequests
      : db.leaveRequests.filter((l) => l.employeeId === user.id);
    res.json({
      leaves: [...leaves].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      balance: computeLeaveBalance(db, user.id),
    });
  });

  app.post('/api/leaves', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const { leaveType, startDate, endDate, isHalfDay, reason } = req.body as {
      leaveType?: LeaveType;
      startDate?: string;
      endDate?: string;
      isHalfDay?: boolean;
      reason?: string;
    };

    const validTypes: LeaveType[] = ['CASUAL', 'SICK', 'EARNED', 'UNPAID'];
    if (!leaveType || !validTypes.includes(leaveType)) {
      res.status(400).json({ error: 'Valid leave type is required.' });
      return;
    }
    if (
      typeof startDate !== 'string' ||
      typeof endDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(endDate)
    ) {
      res.status(400).json({ error: 'Valid start and end dates are required.' });
      return;
    }
    if (typeof reason !== 'string' || reason.trim().length < 3) {
      res.status(400).json({ error: 'Please provide a brief reason.' });
      return;
    }

    const rawDays = daysBetweenInclusive(startDate, endDate);
    if (rawDays <= 0) {
      res.status(400).json({ error: 'End date cannot be before start date.' });
      return;
    }
    const days = isHalfDay && rawDays === 1 ? 0.5 : rawDays;

    const newLeave = {
      id: `lv_${Date.now()}`,
      employeeId: user.id,
      employeeName: user.fullName,
      employeeCode: user.employeeCode,
      department: user.department,
      leaveType,
      startDate,
      endDate,
      days,
      isHalfDay: Boolean(isHalfDay && rawDays === 1),
      reason: reason.trim().slice(0, 400),
      status: 'PENDING' as const,
      reviewedBy: null,
      reviewNote: '',
      createdAt: new Date().toISOString(),
    };

    db.leaveRequests.unshift(newLeave);
    saveDb(db);
    res.status(201).json({ leave: newLeave });
  });

  app.patch(
    '/api/leaves/:id',
    requireAuth,
    requireHrOrAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.leaveRequests.findIndex((l) => l.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Leave request not found.' });
        return;
      }
      const { status, reviewNote } = req.body as {
        status?: 'APPROVED' | 'REJECTED';
        reviewNote?: string;
      };
      if (status !== 'APPROVED' && status !== 'REJECTED') {
        res.status(400).json({ error: 'Status must be APPROVED or REJECTED.' });
        return;
      }

      const leave = db.leaveRequests[idx];
      db.leaveRequests[idx] = {
        ...leave,
        status,
        reviewedBy: req.currentUser!.fullName,
        reviewNote: typeof reviewNote === 'string' ? reviewNote.trim().slice(0, 200) : '',
      };

      // Sync approved leave dates into attendance records
      if (status === 'APPROVED') {
        const start = new Date(`${leave.startDate}T00:00:00`);
        const end = new Date(`${leave.endDate}T00:00:00`);
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
          const dow = d.getDay();
          if (dow === 0 || dow === 6) continue;
          const dateStr = getLocalDateStr(d);
          const attIdx = db.attendance.findIndex(
            (a) => a.employeeId === leave.employeeId && a.date === dateStr
          );
          const leaveAtt = {
            id: attIdx >= 0 ? db.attendance[attIdx].id : `att_${leave.employeeId}_${dateStr}`,
            employeeId: leave.employeeId,
            date: dateStr,
            checkInTime: null,
            checkOutTime: null,
            status: 'LEAVE' as const,
            checkInLat: null,
            checkInLng: null,
            distanceMeters: null,
            isWfh: false,
            lateMinutes: 0,
            workHours: 0,
            notes: `Approved ${leave.leaveType} leave`,
          };
          if (attIdx >= 0) db.attendance[attIdx] = leaveAtt;
          else db.attendance.push(leaveAtt);
        }
      }

      saveDb(db);
      res.json({ leave: db.leaveRequests[idx] });
    }
  );

  // WFH Requests
  app.get('/api/wfh', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const canSeeAll = user.role === 'ADMIN' || user.role === 'HR';
    const requests = canSeeAll
      ? db.wfhRequests
      : db.wfhRequests.filter((w) => w.employeeId === user.id);
    res.json({
      wfhRequests: [...requests].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
    });
  });

  app.post('/api/wfh', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const { startDate, endDate, reason } = req.body as {
      startDate?: string;
      endDate?: string;
      reason?: string;
    };

    if (
      typeof startDate !== 'string' ||
      typeof endDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(endDate)
    ) {
      res.status(400).json({ error: 'Valid start and end dates are required.' });
      return;
    }
    if (daysBetweenInclusive(startDate, endDate) <= 0) {
      res.status(400).json({ error: 'End date cannot be before start date.' });
      return;
    }
    if (typeof reason !== 'string' || reason.trim().length < 3) {
      res.status(400).json({ error: 'Please provide a brief reason for WFH.' });
      return;
    }

    const newReq = {
      id: `wfh_${Date.now()}`,
      employeeId: user.id,
      employeeName: user.fullName,
      employeeCode: user.employeeCode,
      department: user.department,
      startDate,
      endDate,
      reason: reason.trim().slice(0, 400),
      status: 'PENDING' as const,
      reviewedBy: null,
      reviewNote: '',
      createdAt: new Date().toISOString(),
    };

    db.wfhRequests.unshift(newReq);
    saveDb(db);
    res.status(201).json({ wfhRequest: newReq });
  });

  app.patch(
    '/api/wfh/:id',
    requireAuth,
    requireHrOrAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.wfhRequests.findIndex((w) => w.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'WFH request not found.' });
        return;
      }
      const { status, reviewNote } = req.body as {
        status?: 'APPROVED' | 'REJECTED';
        reviewNote?: string;
      };
      if (status !== 'APPROVED' && status !== 'REJECTED') {
        res.status(400).json({ error: 'Status must be APPROVED or REJECTED.' });
        return;
      }

      db.wfhRequests[idx] = {
        ...db.wfhRequests[idx],
        status,
        reviewedBy: req.currentUser!.fullName,
        reviewNote: typeof reviewNote === 'string' ? reviewNote.trim().slice(0, 200) : '',
      };
      saveDb(db);
      res.json({ wfhRequest: db.wfhRequests[idx] });
    }
  );

  // Office structure (Departments, Branches, Holidays, Announcements, Office Settings)
  app.get('/api/structure', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    res.json({
      departments: db.departments,
      levelLeavePolicies: db.levelLeavePolicies,
      branches: db.branches,
      holidays: db.holidays,
      announcements: db.announcements,
      settings: db.settings,
    });
  });

  // ADMIN-ONLY: Verify Employee ID, PAN, Aadhaar, UAN, and Work Email before onboarding
  app.post(
    '/api/admin/employees/verify-fields',
    verifyLimiter,
    requireAuth,
    requireAdmin,
    async (req: AuthedRequest, res) => {
      const db = req.company!;
      const body = req.body as {
        employeeCode?: unknown;
        panNumber?: unknown;
        aadhaarNumber?: unknown;
        uanNumber?: unknown;
        email?: unknown;
      };

      const codeProvided = body.employeeCode !== undefined;
      const rawCode =
        typeof body.employeeCode === 'string'
          ? body.employeeCode.trim().toUpperCase()
          : '';
      const rawPan =
        typeof body.panNumber === 'string'
          ? body.panNumber.trim().toUpperCase()
          : '';
      const rawAadhaar =
        typeof body.aadhaarNumber === 'string'
          ? body.aadhaarNumber.trim()
          : '';
      const rawUan =
        typeof body.uanNumber === 'string' ? body.uanNumber.trim() : '';
      const rawEmail =
        typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

      const codeNonEmpty = rawCode.length > 0;
      const codeMatch = rawCode
        ? db.employees.find(
            (e) => e.employeeCode.trim().toUpperCase() === rawCode
          )
        : undefined;
      const codeUnique = !codeMatch;
      const codeOk = codeNonEmpty && codeUnique;

      const panFormatValid = PAN_REGEX.test(rawPan);
      const panUnique =
        !rawPan ||
        !db.employees.some(
          (e) => (e.panNumber || '').trim().toUpperCase() === rawPan
        );

      const aadhaarFormatValid = AADHAAR_REGEX.test(rawAadhaar);
      const aadhaarUnique =
        !rawAadhaar ||
        !db.employees.some(
          (e) => (e.aadhaarNumber || '').trim() === rawAadhaar
        );

      const uanFormatValid = UAN_REGEX.test(rawUan);
      const uanUnique =
        !rawUan ||
        !db.employees.some(
          (e) => (e.salary?.uanNumber || '').trim() === rawUan
        );

      const emailFormatValid = WORK_EMAIL_REGEX.test(rawEmail);
      const emailUnique =
        !rawEmail ||
        !db.employees.some((e) => e.email.trim().toLowerCase() === rawEmail);
      const mxInfo = emailFormatValid
        ? await checkEmailDomainMx(rawEmail)
        : { mxVerified: false };

      const panOk = panFormatValid && panUnique;
      const aadhaarOk = aadhaarFormatValid && aadhaarUnique;
      const uanOk = uanFormatValid && uanUnique;
      const emailOk = emailFormatValid && emailUnique;

      res.json({
        employeeCode: {
          valid: codeOk,
          message: !codeNonEmpty
            ? 'Employee ID is required.'
            : !codeUnique
            ? `Employee ID ${rawCode} is already assigned to ${codeMatch?.fullName || 'another employee'}.`
            : `Unique Employee ID verified (${rawCode}).`,
        },
        pan: {
          valid: panOk,
          message: !panFormatValid
            ? 'PAN must be 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F).'
            : !panUnique
            ? 'PAN Number is already registered to another employee.'
            : 'Verified PAN format (5 letters, 4 digits, 1 letter).',
        },
        aadhaar: {
          valid: aadhaarOk,
          message: !aadhaarFormatValid
            ? 'Aadhaar Number must be 12 numeric characters only.'
            : !aadhaarUnique
            ? 'Aadhaar Number is already registered to another employee.'
            : 'Verified 12-digit Aadhaar Number.',
        },
        uan: {
          valid: uanOk,
          message: !uanFormatValid
            ? 'UAN Number must be strictly 12 numeric digits (e.g. 100948271102).'
            : !uanUnique
            ? 'UAN Number is already assigned to another employee.'
            : 'Verified 12-digit UAN Number.',
        },
        workEmail: {
          valid: emailOk,
          mxVerified: mxInfo.mxVerified,
          mxHost: mxInfo.mxHost,
          message: !emailFormatValid
            ? 'Enter a valid work email address (e.g. name@company.com).'
            : !emailUnique
            ? 'Work Email is already registered in this company portal.'
            : mxInfo.mxVerified
            ? `Verified & domain mail server confirmed (${mxInfo.mxHost}).`
            : 'Format verified & available for portal registration confirmation.',
        },
        allVerified:
          (!codeProvided || codeOk) && panOk && aadhaarOk && uanOk && emailOk,
      });
    }
  );

  // ADMIN-ONLY: Create employee
  app.post('/api/admin/employees', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
    const db = req.company!;
    const body = req.body as Partial<StoredEmployee> & { password?: string };

    if (
      !body.employeeCode ||
      !body.fullName ||
      !body.email ||
      !body.department ||
      !body.designation
    ) {
      res.status(400).json({
        error:
          'Employee ID, full name, work email, department, and designation are required.',
      });
      return;
    }
    const pwdError = validateNewPassword(body.password);
    if (pwdError) {
      res.status(400).json({ error: pwdError });
      return;
    }

    const cleanEmail = body.email.trim();
    if (!WORK_EMAIL_REGEX.test(cleanEmail)) {
      res.status(400).json({
        error: 'Please enter a valid Work Email address (e.g. name@company.com).',
      });
      return;
    }
    if (
      db.employees.some(
        (e) => e.email.trim().toLowerCase() === cleanEmail.toLowerCase()
      )
    ) {
      res.status(409).json({
        error: `Work Email ${cleanEmail} is already registered in this company portal.`,
      });
      return;
    }

    const rawPan =
      typeof body.panNumber === 'string' ? body.panNumber.trim().toUpperCase() : '';
    const rawAadhaar =
      typeof body.aadhaarNumber === 'string' ? body.aadhaarNumber.trim() : '';
    const rawUan =
      typeof body.salary?.uanNumber === 'string'
        ? body.salary.uanNumber.trim()
        : '';

    if (!rawPan || !PAN_REGEX.test(rawPan)) {
      res.status(400).json({
        error:
          'PAN Number must follow the fixed 10-character format: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F).',
      });
      return;
    }
    if (
      db.employees.some(
        (e) => (e.panNumber || '').trim().toUpperCase() === rawPan
      )
    ) {
      res.status(409).json({
        error: `PAN Number ${rawPan} is already registered to another employee.`,
      });
      return;
    }

    if (!rawAadhaar || !AADHAAR_REGEX.test(rawAadhaar)) {
      res.status(400).json({
        error: 'Aadhaar Number must be verified and strictly 12 characters (digits only).',
      });
      return;
    }
    if (
      db.employees.some((e) => (e.aadhaarNumber || '').trim() === rawAadhaar)
    ) {
      res.status(409).json({
        error: 'This Aadhaar Number is already registered to another employee.',
      });
      return;
    }

    if (!rawUan || !UAN_REGEX.test(rawUan)) {
      res.status(400).json({
        error: 'UAN Number must be verified and strictly 12 digits (e.g. 100948271102).',
      });
      return;
    }
    if (
      db.employees.some((e) => (e.salary?.uanNumber || '').trim() === rawUan)
    ) {
      res.status(409).json({
        error: `UAN Number ${rawUan} is already assigned to another employee.`,
      });
      return;
    }

    const code = body.employeeCode.trim().toUpperCase();
    const existingByCode = db.employees.find(
      (e) => e.employeeCode.trim().toUpperCase() === code
    );
    if (existingByCode) {
      res.status(409).json({
        error: `Employee ID ${code} is already assigned to ${existingByCode.fullName}. Duplicate Employee IDs are not allowed.`,
      });
      return;
    }

    const parsedGender = parseGender(body.gender) ?? 'MALE';
    const avatarCheck = sanitizeAvatarUrl(body.avatarUrl, parsedGender);
    if (!avatarCheck.ok) {
      res.status(400).json({ error: avatarCheck.error });
      return;
    }
    const avatarUrl = avatarCheck.value;

    const panMasked = `${rawPan.slice(0, 5)}****${rawPan.slice(-1)}`;
    const nonNeg = (val: unknown, fallback = 0) => {
      const n = Number(val ?? fallback);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
    };

    const rawAccNumber =
      typeof body.salary?.accountNumber === 'string'
        ? body.salary.accountNumber.replace(/\s+/g, '').trim().slice(0, 24)
        : '';
    const derivedLast4 = rawAccNumber
      ? rawAccNumber.slice(-4)
      : typeof body.salary?.accountLast4 === 'string'
      ? body.salary.accountLast4.trim().slice(0, 4)
      : '';

    const cleanInitialPassword = String(body.password || '').trim();
    const newEmployee: StoredEmployee = {
      id: `emp_${Date.now()}`,
      employeeCode: code,
      passwordHash: hashPassword(cleanInitialPassword),
      passwordVault: encryptPasswordVault(cleanInitialPassword),
      fullName: body.fullName.trim().slice(0, 80),
      email: cleanEmail.slice(0, 120),
      personalEmail:
        typeof body.personalEmail === 'string'
          ? body.personalEmail.trim().slice(0, 120)
          : '',
      phone:
        typeof body.phone === 'string' && body.phone.trim()
          ? body.phone.trim().slice(0, 30)
          : 'Not provided at joining',
      emergencyContactName:
        typeof body.emergencyContactName === 'string'
          ? body.emergencyContactName.trim().slice(0, 80)
          : '',
      emergencyContactPhone:
        typeof body.emergencyContactPhone === 'string'
          ? body.emergencyContactPhone.trim().slice(0, 30)
          : '',
      bloodGroup:
        typeof body.bloodGroup === 'string'
          ? body.bloodGroup.trim().slice(0, 10)
          : '',
      gender: parsedGender,
      nationality:
        typeof body.nationality === 'string'
          ? body.nationality.trim().slice(0, 60)
          : '',
      address:
        typeof body.address === 'string'
          ? body.address.trim().slice(0, 200)
          : '',
      panNumber: rawPan,
      aadhaarNumber: rawAadhaar,
      department: body.department.trim(),
      ...(typeof body.level === 'string' && body.level.trim()
        ? { level: body.level.trim().slice(0, 40) }
        : {}),
      designation: body.designation.trim().slice(0, 80),
      role: body.role === 'ADMIN' || body.role === 'HR' ? body.role : 'EMPLOYEE',
      reportingManagerId: body.reportingManagerId || 'emp_admin_001',
      officeBranch: body.officeBranch || db.settings.headquartersName,
      joiningDate:
        typeof body.joiningDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(body.joiningDate.trim())
          ? body.joiningDate.trim()
          : getLocalDateStr(),
      avatarUrl,
      workMode: (body.workMode as WorkMode) || 'ONSITE',
      isWfhExempt: Boolean(body.isWfhExempt || body.workMode === 'WFH'),
      shiftName: body.shiftName || 'General Day Shift',
      shiftStartTime: body.shiftStartTime || db.settings.shiftStartTime,
      shiftEndTime: body.shiftEndTime || db.settings.shiftEndTime,
      status: 'ACTIVE',
      salary: {
        basic: nonNeg(body.salary?.basic, 50000),
        hra: nonNeg(body.salary?.hra, 20000),
        medicalAllowance: nonNeg(body.salary?.medicalAllowance, 0),
        conveyance: nonNeg(body.salary?.conveyance, 2500),
        specialAllowance: nonNeg(body.salary?.specialAllowance, 15000),
        overtimeAllowance: nonNeg(body.salary?.overtimeAllowance, 0),
        internetAllowance: nonNeg(body.salary?.internetAllowance, 0),
        pfDeduction: nonNeg(body.salary?.pfDeduction, 6000),
        professionalTax: nonNeg(body.salary?.professionalTax, 200),
        tds: nonNeg(body.salary?.tds, 5000),
        medicalInsuranceDeduction: nonNeg(body.salary?.medicalInsuranceDeduction, 0),
        otherDeduction: nonNeg(body.salary?.otherDeduction, 0),
        otherDeductionNote:
          typeof body.salary?.otherDeductionNote === 'string'
            ? body.salary.otherDeductionNote.trim().slice(0, 80)
            : '',
        bankName:
          typeof body.salary?.bankName === 'string'
            ? body.salary.bankName.trim().slice(0, 80)
            : '',
        accountHolderName:
          typeof body.salary?.accountHolderName === 'string'
            ? body.salary.accountHolderName.trim().slice(0, 80)
            : body.fullName.trim().slice(0, 80),
        accountNumber: rawAccNumber,
        accountLast4: derivedLast4,
        ifscCode:
          typeof body.salary?.ifscCode === 'string'
            ? body.salary.ifscCode.trim().toUpperCase().slice(0, 15)
            : '',
        bankBranch:
          typeof body.salary?.bankBranch === 'string'
            ? body.salary.bankBranch.trim().slice(0, 100)
            : '',
        accountType:
          body.salary?.accountType === 'SAVINGS' ||
          body.salary?.accountType === 'CURRENT' ||
          body.salary?.accountType === 'SALARY'
            ? body.salary.accountType
            : 'SALARY',
        upiId:
          typeof body.salary?.upiId === 'string'
            ? body.salary.upiId.trim().slice(0, 80)
            : '',
        panMasked,
        uanNumber: rawUan,
        currency: body.salary?.currency || 'INR',
        taxProfile: sanitizeTaxProfile(body.salary?.taxProfile),
      },
      editedSharedFields: [],
    };

    const portalUrl = resolveSafePortalUrl(req);
    const registrationConfirmation =
      await dispatchPortalRegistrationConfirmation({
        employeeId: newEmployee.id,
        employeeCode: newEmployee.employeeCode,
        fullName: newEmployee.fullName,
        recipientEmail: newEmployee.email,
        companyName: db.settings.companyName,
        companyCode: db.companyCode,
        joiningDate: newEmployee.joiningDate,
        designation: newEmployee.designation,
        department: newEmployee.department,
        portalUrl,
      });

    db.employees.push(newEmployee);
    db.portalConfirmations = [
      registrationConfirmation,
      ...(db.portalConfirmations || []),
    ].slice(0, 50);
    saveDb(db);
    res.status(201).json({
      employee: toPrivateEmployee(db, newEmployee, true),
      registrationConfirmation,
    });
  });

  // ADMIN-ONLY: Edit employee profile (including salary & WFH flag)
  app.put(
    '/api/admin/employees/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.employees.findIndex((e) => e.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }

      const existing = db.employees[idx];
      const body = req.body as Partial<StoredEmployee>;

      if (typeof body.employeeCode === 'string' && body.employeeCode.trim()) {
        const nextCode = body.employeeCode.trim().toUpperCase();
        const codeCollision = db.employees.find(
          (e) =>
            e.id !== existing.id &&
            e.employeeCode.trim().toUpperCase() === nextCode
        );
        if (codeCollision) {
          res.status(409).json({
            error: `Employee ID ${nextCode} is already assigned to ${codeCollision.fullName}.`,
          });
          return;
        }
      }

      if (typeof body.email === 'string') {
        const nextEmail = body.email.trim();
        if (!WORK_EMAIL_REGEX.test(nextEmail)) {
          res.status(400).json({ error: 'Please enter a valid Work Email address.' });
          return;
        }
        if (
          db.employees.some(
            (e) =>
              e.id !== existing.id &&
              e.email.trim().toLowerCase() === nextEmail.toLowerCase()
          )
        ) {
          res.status(409).json({
            error: `Work Email ${nextEmail} is already registered to another employee.`,
          });
          return;
        }
      }

      if (typeof body.panNumber === 'string' && body.panNumber.trim()) {
        const nextPan = body.panNumber.trim().toUpperCase();
        if (!nextPan.includes('*')) {
          if (!PAN_REGEX.test(nextPan)) {
            res.status(400).json({
              error:
                'PAN Number must follow the fixed 10-character format: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F).',
            });
            return;
          }
          if (
            db.employees.some(
              (e) =>
                e.id !== existing.id &&
                (e.panNumber || '').trim().toUpperCase() === nextPan
            )
          ) {
            res.status(409).json({
              error: `PAN Number ${nextPan} is already assigned to another employee.`,
            });
            return;
          }
        }
      }

      if (typeof body.aadhaarNumber === 'string' && body.aadhaarNumber.trim()) {
        const nextAadhaar = body.aadhaarNumber.trim();
        if (!AADHAAR_REGEX.test(nextAadhaar)) {
          res.status(400).json({
            error: 'Aadhaar Number must be verified and strictly 12 characters (digits only).',
          });
          return;
        }
        if (
          db.employees.some(
            (e) =>
              e.id !== existing.id &&
              (e.aadhaarNumber || '').trim() === nextAadhaar
          )
        ) {
          res.status(409).json({
            error: 'This Aadhaar Number is already registered to another employee.',
          });
          return;
        }
      }

      if (
        typeof body.salary?.uanNumber === 'string' &&
        body.salary.uanNumber.trim() &&
        body.salary.uanNumber.trim() !== 'Not Assigned'
      ) {
        const nextUan = body.salary.uanNumber.trim();
        if (!UAN_REGEX.test(nextUan)) {
          res.status(400).json({
            error: 'UAN Number must be strictly 12 digits (e.g. 100948271102).',
          });
          return;
        }
        if (
          db.employees.some(
            (e) =>
              e.id !== existing.id &&
              (e.salary?.uanNumber || '').trim() === nextUan
          )
        ) {
          res.status(409).json({
            error: `UAN Number ${nextUan} is already assigned to another employee.`,
          });
          return;
        }
      }

      const editGender = parseGender(body.gender) ?? existing.gender;
      let editAvatarUrl = existing.avatarUrl;
      if (body.avatarUrl !== undefined) {
        const avCheck = sanitizeAvatarUrl(body.avatarUrl, editGender);
        if (!avCheck.ok) {
          res.status(400).json({ error: avCheck.error });
          return;
        }
        editAvatarUrl = avCheck.value;
      } else if (
        editGender &&
        (!existing.avatarUrl || existing.avatarUrl.startsWith('emoji:'))
      ) {
        editAvatarUrl = genderPlaceholderAvatar(editGender);
      }

      const editAccNumber =
        typeof body.salary?.accountNumber === 'string'
          ? body.salary.accountNumber.replace(/\s+/g, '').trim().slice(0, 24)
          : existing.salary.accountNumber ?? '';
      const editAccLast4 = editAccNumber
        ? editAccNumber.slice(-4)
        : typeof body.salary?.accountLast4 === 'string' && body.salary.accountLast4.trim()
        ? body.salary.accountLast4.trim().slice(0, 4)
        : existing.salary.accountLast4;

      const nextRole =
        existing.employeeCode === 'ADMIN-001'
          ? 'ADMIN'
          : body.role === 'ADMIN' || body.role === 'HR' || body.role === 'EMPLOYEE'
          ? body.role
          : existing.role;
      const nextStatus =
        existing.employeeCode === 'ADMIN-001'
          ? 'ACTIVE'
          : body.status === 'ACTIVE' || body.status === 'INACTIVE'
          ? body.status
          : existing.status;
      const shouldRevokeTokens =
        nextRole !== existing.role || nextStatus !== existing.status;

      const nonNegSal = (val: unknown, fallback: number) => {
        if (val === undefined) return fallback;
        const n = Number(val);
        return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fallback;
      };

      const validTime = (val: unknown, fallback: string) =>
        typeof val === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(val.trim())
          ? val.trim()
          : fallback;

      const updated: StoredEmployee = {
        ...existing,
        ...(shouldRevokeTokens
          ? { tokenVersion: (existing.tokenVersion ?? 1) + 1 }
          : {}),
        fullName:
          typeof body.fullName === 'string' && body.fullName.trim()
            ? body.fullName.trim().slice(0, 80)
            : existing.fullName,
        email:
          typeof body.email === 'string' && body.email.trim()
            ? body.email.trim().slice(0, 120)
            : existing.email,
        personalEmail:
          typeof body.personalEmail === 'string'
            ? body.personalEmail.trim().slice(0, 120)
            : existing.personalEmail,
        phone:
          typeof body.phone === 'string'
            ? body.phone.trim().slice(0, 30)
            : existing.phone,
        emergencyContactName:
          typeof body.emergencyContactName === 'string'
            ? body.emergencyContactName.trim().slice(0, 80)
            : existing.emergencyContactName,
        emergencyContactPhone:
          typeof body.emergencyContactPhone === 'string'
            ? body.emergencyContactPhone.trim().slice(0, 30)
            : existing.emergencyContactPhone,
        bloodGroup:
          typeof body.bloodGroup === 'string'
            ? body.bloodGroup.trim().slice(0, 10)
            : existing.bloodGroup,
        ...(editGender ? { gender: editGender } : {}),
        nationality:
          typeof body.nationality === 'string'
            ? body.nationality.trim().slice(0, 60)
            : existing.nationality,
        avatarUrl: editAvatarUrl,
        address:
          typeof body.address === 'string'
            ? body.address.trim().slice(0, 200)
            : existing.address,
        panNumber:
          typeof body.panNumber === 'string' && body.panNumber.trim()
            ? body.panNumber.trim().toUpperCase().slice(0, 15)
            : existing.panNumber,
        aadhaarNumber:
          typeof body.aadhaarNumber === 'string' && body.aadhaarNumber.trim()
            ? body.aadhaarNumber.replace(/[\s-]/g, '').trim().slice(0, 16)
            : existing.aadhaarNumber,
        department:
          typeof body.department === 'string' && body.department.trim()
            ? body.department.trim()
            : existing.department,
        level:
          typeof body.level === 'string'
            ? body.level.trim().slice(0, 40) || undefined
            : existing.level,
        designation:
          typeof body.designation === 'string' && body.designation.trim()
            ? body.designation.trim().slice(0, 80)
            : existing.designation,
        role: nextRole,
        reportingManagerId:
          body.reportingManagerId !== undefined
            ? body.reportingManagerId
            : existing.reportingManagerId,
        officeBranch:
          typeof body.officeBranch === 'string'
            ? body.officeBranch.trim()
            : existing.officeBranch,
        joiningDate:
          typeof body.joiningDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(body.joiningDate.trim())
            ? body.joiningDate.trim()
            : existing.joiningDate,
        workMode:
          body.workMode === 'ONSITE' ||
          body.workMode === 'HYBRID' ||
          body.workMode === 'WFH'
            ? body.workMode
            : existing.workMode,
        isWfhExempt:
          typeof body.isWfhExempt === 'boolean'
            ? body.isWfhExempt
            : existing.isWfhExempt,
        shiftStartTime: validTime(body.shiftStartTime, existing.shiftStartTime),
        shiftEndTime: validTime(body.shiftEndTime, existing.shiftEndTime),
        status: nextStatus,
        salary: body.salary
          ? {
              ...existing.salary,
              basic: nonNegSal(body.salary.basic, existing.salary.basic),
              hra: nonNegSal(body.salary.hra, existing.salary.hra),
              medicalAllowance: nonNegSal(
                body.salary.medicalAllowance,
                existing.salary.medicalAllowance ?? 0
              ),
              conveyance: nonNegSal(body.salary.conveyance, existing.salary.conveyance),
              specialAllowance: nonNegSal(
                body.salary.specialAllowance,
                existing.salary.specialAllowance
              ),
              overtimeAllowance: nonNegSal(
                body.salary.overtimeAllowance,
                existing.salary.overtimeAllowance ?? 0
              ),
              internetAllowance: nonNegSal(
                body.salary.internetAllowance,
                existing.salary.internetAllowance ?? 0
              ),
              pfDeduction: nonNegSal(body.salary.pfDeduction, existing.salary.pfDeduction),
              professionalTax: nonNegSal(
                body.salary.professionalTax,
                existing.salary.professionalTax
              ),
              tds: nonNegSal(body.salary.tds, existing.salary.tds),
              medicalInsuranceDeduction: nonNegSal(
                body.salary.medicalInsuranceDeduction,
                existing.salary.medicalInsuranceDeduction ?? 0
              ),
              otherDeduction: nonNegSal(
                body.salary.otherDeduction,
                existing.salary.otherDeduction ?? 0
              ),
              otherDeductionNote:
                typeof body.salary.otherDeductionNote === 'string'
                  ? body.salary.otherDeductionNote.trim().slice(0, 80)
                  : existing.salary.otherDeductionNote ?? '',
              bankName:
                typeof body.salary.bankName === 'string'
                  ? body.salary.bankName.trim().slice(0, 80)
                  : existing.salary.bankName,
              accountHolderName:
                typeof body.salary.accountHolderName === 'string'
                  ? body.salary.accountHolderName.trim().slice(0, 80)
                  : existing.salary.accountHolderName ?? existing.fullName,
              accountNumber: editAccNumber,
              accountLast4: editAccLast4,
              ifscCode:
                typeof body.salary.ifscCode === 'string'
                  ? body.salary.ifscCode.trim().toUpperCase().slice(0, 15)
                  : existing.salary.ifscCode ?? '',
              bankBranch:
                typeof body.salary.bankBranch === 'string'
                  ? body.salary.bankBranch.trim().slice(0, 100)
                  : existing.salary.bankBranch ?? '',
              accountType:
                body.salary.accountType === 'SAVINGS' ||
                body.salary.accountType === 'CURRENT' ||
                body.salary.accountType === 'SALARY'
                  ? body.salary.accountType
                  : existing.salary.accountType ?? 'SALARY',
              upiId:
                typeof body.salary.upiId === 'string'
                  ? body.salary.upiId.trim().slice(0, 80)
                  : existing.salary.upiId ?? '',
              panMasked:
                typeof body.panNumber === 'string' && body.panNumber.trim().length >= 6
                  ? `${body.panNumber.trim().toUpperCase().slice(0, 5)}****${body.panNumber
                      .trim()
                      .toUpperCase()
                      .slice(-1)}`
                  : body.salary.panMasked || existing.salary.panMasked,
              uanNumber:
                typeof body.salary.uanNumber === 'string'
                  ? body.salary.uanNumber.trim().slice(0, 20)
                  : existing.salary.uanNumber,
              currency: body.salary.currency || existing.salary.currency,
              taxProfile: sanitizeTaxProfile(
                body.salary.taxProfile,
                existing.salary.taxProfile
              ),
            }
          : existing.salary,
        leaveOverride:
          body.leaveOverride === null
            ? null
            : body.leaveOverride &&
              typeof body.leaveOverride === 'object' &&
              Number.isFinite(Number(body.leaveOverride.casualTotal)) &&
              Number.isFinite(Number(body.leaveOverride.sickTotal)) &&
              Number.isFinite(Number(body.leaveOverride.earnedTotal))
            ? {
                casualTotal: Math.max(0, Math.min(365, Math.round(Number(body.leaveOverride.casualTotal)))),
                sickTotal: Math.max(0, Math.min(365, Math.round(Number(body.leaveOverride.sickTotal)))),
                earnedTotal: Math.max(0, Math.min(365, Math.round(Number(body.leaveOverride.earnedTotal)))),
              }
            : existing.leaveOverride,
      };

      db.employees[idx] = updated;
      saveDb(db);
      res.json({ employee: toPrivateEmployee(db, updated, true) });
    }
  );

  // ADMIN-ONLY: Reveal an employee's stored password (decrypted from Admin vault)
  app.get(
    '/api/admin/employees/:id/password',
    adminSecretLimiter,
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const emp = db.employees.find((e) => e.id === req.params.id);
      if (!emp) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }
      const revealed = decryptPasswordVault(emp.passwordVault);
      res.json({
        employeeCode: emp.employeeCode,
        password: revealed,
      });
    }
  );

  // ADMIN-ONLY: Reset / update an employee's password (revokes prior sessions)
  app.put(
    '/api/admin/employees/:id/password',
    adminSecretLimiter,
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.employees.findIndex((e) => e.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }
      const { newPassword } = req.body as { newPassword?: string };
      const pwdError = validateNewPassword(newPassword);
      if (pwdError) {
        res.status(400).json({ error: pwdError });
        return;
      }

      const trimmed = newPassword!.trim();
      db.employees[idx].passwordHash = hashPassword(trimmed);
      db.employees[idx].passwordVault = encryptPasswordVault(trimmed);
      db.employees[idx].tokenVersion = (db.employees[idx].tokenVersion ?? 1) + 1;
      saveDb(db);
      res.json({
        message: `Password updated for ${db.employees[idx].fullName} (${db.employees[idx].employeeCode}).`,
      });
    }
  );

  // ADMIN-ONLY: Remove an employee from the company portal
  app.delete(
    '/api/admin/employees/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const targetId = req.params.id;
      const idx = db.employees.findIndex((e) => e.id === targetId);
      if (idx === -1) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }
      const target = db.employees[idx];
      if (target.id === req.currentUser!.id) {
        res.status(400).json({ error: 'You cannot remove your own active Admin account.' });
        return;
      }
      if (target.employeeCode === 'ADMIN-001') {
        res.status(400).json({ error: 'Primary company administrator cannot be removed.' });
        return;
      }

      db.employees.splice(idx, 1);
      // Clean up manager links & assigned assets
      db.employees.forEach((emp) => {
        if (emp.reportingManagerId === targetId) {
          emp.reportingManagerId = null;
        }
      });
      db.departments.forEach((dept) => {
        if (dept.headEmployeeId === targetId) {
          dept.headEmployeeId = null;
          dept.headName = 'Unassigned';
        }
      });
      db.assets.forEach((ast) => {
        if (ast.assignedToId === targetId) {
          ast.assignedToId = null;
          ast.assignedToName = null;
          ast.assignedDate = null;
          ast.status = 'AVAILABLE';
        }
      });

      saveDb(db);
      res.json({
        message: `Removed ${target.fullName} (${target.employeeCode}) from the portal.`,
      });
    }
  );

  // ADMIN-ONLY: Update office settings, company details & geofence (20-150m circle)
  app.put('/api/admin/settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const db = req.company!;
    const body = req.body as Partial<typeof db.settings>;

    if (typeof body.companyName === 'string' && body.companyName.trim()) {
      db.settings.companyName = body.companyName.trim().slice(0, 80);
    }
    if (typeof body.logoUrl === 'string') {
      const trimmedLogo = body.logoUrl.trim();
      if (!trimmedLogo) {
        db.settings.logoUrl = '';
      } else if (
        /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmedLogo) &&
        trimmedLogo.length <= 450000
      ) {
        db.settings.logoUrl = trimmedLogo;
      } else {
        let validHttpUrl = false;
        try {
          const parsed = new URL(trimmedLogo);
          const isLocalHttp =
            parsed.protocol === 'http:' &&
            (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
          validHttpUrl =
            (parsed.protocol === 'https:' || isLocalHttp) &&
            trimmedLogo.length <= 500;
        } catch {
          validHttpUrl = false;
        }
        if (!validHttpUrl) {
          res.status(400).json({
            error:
              'Company logo must be a valid image upload (PNG, JPG, WEBP, GIF) or https:// image URL.',
          });
          return;
        }
        db.settings.logoUrl = trimmedLogo;
      }
    }
    if (typeof body.tagline === 'string') {
      db.settings.tagline = body.tagline.trim().slice(0, 140);
    }
    if (typeof body.legalName === 'string') {
      db.settings.legalName = body.legalName.trim().slice(0, 120);
    }
    if (typeof body.companyType === 'string') {
      db.settings.companyType = body.companyType.trim().slice(0, 60);
    }
    if (typeof body.industry === 'string') {
      db.settings.industry = body.industry.trim().slice(0, 80);
    }
    if (typeof body.foundedYear === 'string') {
      db.settings.foundedYear = body.foundedYear.trim().slice(0, 10);
    }
    if (typeof body.website === 'string') {
      const trimmedSite = body.website.trim().slice(0, 160);
      if (!trimmedSite) {
        db.settings.website = '';
      } else {
        const candidateSite = /^https?:\/\//i.test(trimmedSite)
          ? trimmedSite
          : `https://${trimmedSite}`;
        try {
          const parsedSite = new URL(candidateSite);
          if (parsedSite.protocol !== 'https:' && parsedSite.protocol !== 'http:') {
            res.status(400).json({ error: 'Company website must be a valid http/https URL.' });
            return;
          }
          db.settings.website = parsedSite.toString().slice(0, 160);
        } catch {
          res.status(400).json({ error: 'Company website must be a valid URL.' });
          return;
        }
      }
    }
    if (typeof body.supportEmail === 'string') {
      const trimmedSupport = body.supportEmail.trim().slice(0, 120);
      if (trimmedSupport && !WORK_EMAIL_REGEX.test(trimmedSupport)) {
        res.status(400).json({ error: 'Please enter a valid HR/Support email address.' });
        return;
      }
      db.settings.supportEmail = trimmedSupport;
    }
    if (typeof body.contactPhone === 'string') {
      db.settings.contactPhone = body.contactPhone.trim().slice(0, 40);
    }
    if (typeof body.cinNumber === 'string') {
      db.settings.cinNumber = body.cinNumber.trim().toUpperCase().slice(0, 30);
    }
    if (typeof body.gstNumber === 'string') {
      db.settings.gstNumber = body.gstNumber.trim().toUpperCase().slice(0, 25);
    }
    if (typeof body.companyPanNumber === 'string') {
      db.settings.companyPanNumber = body.companyPanNumber.trim().toUpperCase().slice(0, 20);
    }
    if (typeof body.tanNumber === 'string') {
      db.settings.tanNumber = body.tanNumber.trim().toUpperCase().slice(0, 20);
    }
    if (typeof body.aboutCompany === 'string') {
      db.settings.aboutCompany = body.aboutCompany.trim().slice(0, 800);
    }
    if (typeof body.headquartersName === 'string' && body.headquartersName.trim()) {
      db.settings.headquartersName = body.headquartersName.trim().slice(0, 80);
    }
    if (typeof body.address === 'string' && body.address.trim()) {
      db.settings.address = body.address.trim().slice(0, 200);
    }
    if (
      typeof body.latitude === 'number' &&
      Number.isFinite(body.latitude) &&
      body.latitude >= -90 &&
      body.latitude <= 90
    ) {
      db.settings.latitude = body.latitude;
    }
    if (
      typeof body.longitude === 'number' &&
      Number.isFinite(body.longitude) &&
      body.longitude >= -180 &&
      body.longitude <= 180
    ) {
      db.settings.longitude = body.longitude;
    }
    if (typeof body.radiusMeters === 'number' && Number.isFinite(body.radiusMeters)) {
      db.settings.radiusMeters = Math.min(150, Math.max(20, Math.round(body.radiusMeters)));
    }
    if (typeof body.shiftStartTime === 'string' && /^\d{2}:\d{2}$/.test(body.shiftStartTime)) {
      db.settings.shiftStartTime = body.shiftStartTime;
    }
    if (typeof body.lateCutoffTime === 'string' && /^\d{2}:\d{2}$/.test(body.lateCutoffTime)) {
      db.settings.lateCutoffTime = body.lateCutoffTime;
    }
    if (typeof body.shiftEndTime === 'string' && /^\d{2}:\d{2}$/.test(body.shiftEndTime)) {
      db.settings.shiftEndTime = body.shiftEndTime;
    }
    if (Array.isArray(body.workingDays)) {
      const cleaned = Array.from(
        new Set(
          body.workingDays
            .map((d) => Number(d))
            .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        )
      ).sort((a, b) => a - b);
      if (cleaned.length > 0) {
        db.settings.workingDays = cleaned;
      }
    }

    saveDb(db);
    res.json({ settings: db.settings });
  });

  // ADMIN-ONLY: Create announcement
  app.post(
    '/api/admin/announcements',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const { title, body, category } = req.body as {
        title?: string;
        body?: string;
        category?: 'POLICY' | 'EVENT' | 'PAYROLL' | 'GENERAL';
      };
      if (!title?.trim() || !body?.trim()) {
        res.status(400).json({ error: 'Title and message are required.' });
        return;
      }
      const ann = {
        id: `ann_${Date.now()}`,
        title: title.trim().slice(0, 100),
        body: body.trim().slice(0, 600),
        category: category || 'GENERAL',
        authorName: req.currentUser!.fullName,
        createdAt: new Date().toISOString(),
      };
      db.announcements.unshift(ann);
      saveDb(db);
      res.status(201).json({ announcement: ann });
    }
  );

  app.post(
    '/api/admin/departments',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const { name, code, level, wing, description, headEmployeeId } = req.body as {
        name?: string;
        code?: string;
        level?: string;
        wing?: string;
        description?: string;
        headEmployeeId?: string;
      };
      if (!name?.trim() || !code?.trim()) {
        res.status(400).json({ error: 'Department name and code are required.' });
        return;
      }
      if (!level?.trim()) {
        res.status(400).json({ error: 'Department level is mandatory.' });
        return;
      }

      const cleanLevel = level.trim().slice(0, 40);
      const cleanWing = typeof wing === 'string' ? wing.trim().slice(0, 40) : '';
      const floorZone = cleanWing ? `${cleanLevel} · ${cleanWing}` : cleanLevel;

      const head = headEmployeeId
        ? db.employees.find((e) => e.id === headEmployeeId)
        : undefined;
      const dept = {
        id: `dept_${Date.now()}`,
        name: name.trim().slice(0, 60),
        code: code.trim().toUpperCase().slice(0, 8),
        headEmployeeId: head ? head.id : null,
        headName: head ? head.fullName : 'Unassigned',
        level: cleanLevel,
        ...(cleanWing ? { wing: cleanWing } : {}),
        floorZone,
        description: (description || 'Company functional division.').trim().slice(0, 200),
      };
      db.departments.push(dept);

      if (
        !db.levelLeavePolicies.some(
          (p) => p.level.trim().toLowerCase() === cleanLevel.toLowerCase()
        )
      ) {
        db.levelLeavePolicies.push({
          level: cleanLevel,
          casualTotal: 12,
          sickTotal: 8,
          earnedTotal: 15,
        });
      }

      saveDb(db);
      res.status(201).json({ department: dept });
    }
  );

  app.put(
    '/api/admin/departments/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.departments.findIndex((d) => d.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Department not found.' });
        return;
      }
      const existing = db.departments[idx];
      const { name, code, level, wing, description } = req.body as {
        name?: string;
        code?: string;
        level?: string;
        wing?: string;
        description?: string;
      };
      if (!name?.trim() || !code?.trim()) {
        res.status(400).json({ error: 'Department name and code are required.' });
        return;
      }
      if (!level?.trim()) {
        res.status(400).json({ error: 'Department level is mandatory.' });
        return;
      }

      const cleanName = name.trim().slice(0, 60);
      const cleanCode = code.trim().toUpperCase().slice(0, 8);
      const cleanLevel = level.trim().slice(0, 40);
      const cleanWing = typeof wing === 'string' ? wing.trim().slice(0, 40) : '';
      const floorZone = cleanWing ? `${cleanLevel} · ${cleanWing}` : cleanLevel;

      if (existing.name !== cleanName) {
        db.employees.forEach((emp) => {
          if (emp.department === existing.name) {
            emp.department = cleanName;
          }
        });
      }

      db.departments[idx] = {
        ...existing,
        name: cleanName,
        code: cleanCode,
        level: cleanLevel,
        wing: cleanWing || undefined,
        floorZone,
        description:
          typeof description === 'string' && description.trim()
            ? description.trim().slice(0, 200)
            : existing.description,
      };

      if (
        !db.levelLeavePolicies.some(
          (p) => p.level.trim().toLowerCase() === cleanLevel.toLowerCase()
        )
      ) {
        db.levelLeavePolicies.push({
          level: cleanLevel,
          casualTotal: 12,
          sickTotal: 8,
          earnedTotal: 15,
        });
      }

      saveDb(db);
      res.json({ department: db.departments[idx] });
    }
  );

  app.post(
    '/api/admin/holidays',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const { date, name, type } = req.body as {
        date?: string;
        name?: string;
        type?: 'NATIONAL' | 'COMPANY' | 'OPTIONAL';
      };
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !name?.trim()) {
        res.status(400).json({ error: 'Valid holiday date and name are required.' });
        return;
      }
      const holiday = {
        id: `hol_${Date.now()}`,
        date,
        name: name.trim().slice(0, 80),
        type: type || 'COMPANY',
      };
      db.holidays.push(holiday);
      db.holidays.sort((a, b) => a.date.localeCompare(b.date));
      saveDb(db);
      res.status(201).json({ holiday });
    }
  );

  app.delete(
    '/api/admin/announcements/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.announcements.findIndex((a) => a.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Announcement not found.' });
        return;
      }
      db.announcements.splice(idx, 1);
      saveDb(db);
      res.json({ ok: true });
    }
  );

  app.delete(
    '/api/admin/departments/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.departments.findIndex((d) => d.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Department not found.' });
        return;
      }
      db.departments.splice(idx, 1);
      saveDb(db);
      res.json({ ok: true });
    }
  );

  // ADMIN-ONLY: Create or update leave balance allocation for a Level
  app.put(
    '/api/admin/leave-policies',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const { level, casualTotal, sickTotal, earnedTotal } = req.body as {
        level?: string;
        casualTotal?: number;
        sickTotal?: number;
        earnedTotal?: number;
      };

      if (!level?.trim()) {
        res.status(400).json({ error: 'Level name is required.' });
        return;
      }

      const c = Number(casualTotal);
      const s = Number(sickTotal);
      const e = Number(earnedTotal);
      if (
        !Number.isFinite(c) ||
        !Number.isFinite(s) ||
        !Number.isFinite(e) ||
        c < 0 ||
        s < 0 ||
        e < 0 ||
        c > 365 ||
        s > 365 ||
        e > 365
      ) {
        res.status(400).json({
          error: 'Casual, Sick, and Earned leave totals must be between 0 and 365 days.',
        });
        return;
      }

      const cleanLevel = level.trim().slice(0, 40);
      const policy = {
        level: cleanLevel,
        casualTotal: Math.round(c),
        sickTotal: Math.round(s),
        earnedTotal: Math.round(e),
      };

      const idx = db.levelLeavePolicies.findIndex(
        (p) => p.level.trim().toLowerCase() === cleanLevel.toLowerCase()
      );
      if (idx >= 0) {
        db.levelLeavePolicies[idx] = policy;
      } else {
        db.levelLeavePolicies.push(policy);
      }

      saveDb(db);
      res.json({ policy, levelLeavePolicies: db.levelLeavePolicies });
    }
  );

  app.delete(
    '/api/admin/leave-policies/:level',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const targetLevel = decodeURIComponent(req.params.level).trim().toLowerCase();
      const idx = db.levelLeavePolicies.findIndex(
        (p) => p.level.trim().toLowerCase() === targetLevel
      );
      if (idx === -1) {
        res.status(404).json({ error: 'Level leave policy not found.' });
        return;
      }
      db.levelLeavePolicies.splice(idx, 1);
      saveDb(db);
      res.json({ ok: true, levelLeavePolicies: db.levelLeavePolicies });
    }
  );

  app.post(
    '/api/admin/branches',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const { name, city, address, capacity, facilities } = req.body as {
        name?: string;
        city?: string;
        address?: string;
        capacity?: number;
        facilities?: string[];
      };
      if (!name?.trim() || !city?.trim()) {
        res.status(400).json({ error: 'Branch name and city are required.' });
        return;
      }
      const cleanFacilities = Array.isArray(facilities)
        ? facilities.map((f) => String(f).trim()).filter(Boolean).slice(0, 6)
        : ['Workstations', 'Meeting Rooms'];
      const branch = {
        id: `br_${Date.now()}`,
        name: name.trim().slice(0, 80),
        city: city.trim().slice(0, 50),
        address: (address || db.settings.address).trim().slice(0, 200),
        capacity: Math.max(1, Math.min(5000, Number(capacity) || 40)),
        facilities: cleanFacilities.length > 0 ? cleanFacilities : ['Office Space'],
        isHeadquarters: false,
      };
      db.branches.push(branch);
      saveDb(db);
      res.status(201).json({ branch });
    }
  );

  app.delete(
    '/api/admin/branches/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.branches.findIndex((b) => b.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Office branch not found.' });
        return;
      }
      if (db.branches.length <= 1) {
        res.status(400).json({ error: 'At least one office branch must remain active.' });
        return;
      }
      db.branches.splice(idx, 1);
      saveDb(db);
      res.json({ ok: true });
    }
  );

  app.delete(
    '/api/admin/holidays/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.holidays.findIndex((h) => h.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Holiday not found.' });
        return;
      }
      db.holidays.splice(idx, 1);
      saveDb(db);
      res.json({ ok: true });
    }
  );

  // ==================== RECRUITMENT ====================
  app.get('/api/recruitment', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const role = req.currentUser!.role;
    const isHrOrAdmin = role === 'ADMIN' || role === 'HR';
    res.json({
      jobs: [...db.jobs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      candidates: isHrOrAdmin
        ? [...db.candidates].sort((a, b) => b.appliedAt.localeCompare(a.appliedAt))
        : [],
    });
  });

  app.post(
    '/api/recruitment/jobs',
    requireAuth,
    requireHrOrAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const { title, department, location, employmentType, openings } = req.body as {
        title?: string;
        department?: string;
        location?: string;
        employmentType?: 'FULL_TIME' | 'CONTRACT' | 'INTERN';
        openings?: number;
      };
      if (!title?.trim() || !department?.trim()) {
        res.status(400).json({ error: 'Job title and department are required.' });
        return;
      }
      const validType: 'FULL_TIME' | 'CONTRACT' | 'INTERN' =
        employmentType === 'CONTRACT' || employmentType === 'INTERN'
          ? employmentType
          : 'FULL_TIME';
      const job = {
        id: `job_${Date.now()}`,
        title: title.trim().slice(0, 100),
        department: department.trim().slice(0, 60),
        location: (location || db.settings.headquartersName).trim().slice(0, 100),
        employmentType: validType,
        openings: Math.max(1, Math.min(50, Number(openings) || 1)),
        status: 'OPEN' as const,
        createdAt: new Date().toISOString(),
      };
      db.jobs.unshift(job);
      saveDb(db);
      res.status(201).json({ job });
    }
  );

  app.patch(
    '/api/recruitment/jobs/:id',
    requireAuth,
    requireHrOrAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.jobs.findIndex((j) => j.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Job requisition not found.' });
        return;
      }
      const { status } = req.body as { status?: 'OPEN' | 'CLOSED' };
      if (status !== 'OPEN' && status !== 'CLOSED') {
        res.status(400).json({ error: 'Valid job status required.' });
        return;
      }
      db.jobs[idx] = { ...db.jobs[idx], status };
      saveDb(db);
      res.json({ job: db.jobs[idx] });
    }
  );

  app.post(
    '/api/recruitment/candidates',
    requireAuth,
    requireHrOrAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const { jobId, fullName, email, experienceYears, notes } = req.body as {
        jobId?: string;
        fullName?: string;
        email?: string;
        experienceYears?: number;
        notes?: string;
      };
      const job = db.jobs.find((j) => j.id === jobId);
      if (!job) {
        res.status(404).json({ error: 'Selected job requisition not found.' });
        return;
      }
      if (!fullName?.trim() || !email?.trim() || !WORK_EMAIL_REGEX.test(email.trim())) {
        res.status(400).json({ error: 'Candidate name and a valid email address are required.' });
        return;
      }
      const candidate = {
        id: `cand_${Date.now()}`,
        jobId: job.id,
        jobTitle: job.title,
        fullName: fullName.trim().slice(0, 80),
        email: email.trim().slice(0, 120),
        experienceYears: Math.max(0, Math.min(40, Number(experienceYears) || 0)),
        stage: 'APPLIED' as CandidateStage,
        notes: typeof notes === 'string' ? notes.trim().slice(0, 300) : '',
        appliedAt: new Date().toISOString(),
      };
      db.candidates.unshift(candidate);
      saveDb(db);
      res.status(201).json({ candidate });
    }
  );

  app.patch(
    '/api/recruitment/candidates/:id',
    requireAuth,
    requireHrOrAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.candidates.findIndex((c) => c.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Candidate not found.' });
        return;
      }
      const { stage, notes } = req.body as {
        stage?: CandidateStage;
        notes?: string;
      };
      const validStages: CandidateStage[] = [
        'APPLIED',
        'SCREENING',
        'INTERVIEW',
        'OFFER',
        'HIRED',
        'REJECTED',
      ];
      if (!stage || !validStages.includes(stage)) {
        res.status(400).json({ error: 'Valid candidate pipeline stage required.' });
        return;
      }
      db.candidates[idx] = {
        ...db.candidates[idx],
        stage,
        notes:
          typeof notes === 'string'
            ? notes.trim().slice(0, 300)
            : db.candidates[idx].notes,
      };
      saveDb(db);
      res.json({ candidate: db.candidates[idx] });
    }
  );

  // ==================== EXPENSE MANAGEMENT ====================
  app.get('/api/expenses', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const canSeeAll = user.role === 'ADMIN' || user.role === 'HR';
    const items = canSeeAll
      ? db.expenses
      : db.expenses.filter((e) => e.employeeId === user.id);
    res.json({
      expenses: [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  });

  app.post('/api/expenses', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const { category, title, amount, expenseDate, notes } = req.body as {
      category?: ExpenseCategory;
      title?: string;
      amount?: number;
      expenseDate?: string;
      notes?: string;
    };
    const validCats: ExpenseCategory[] = [
      'TRAVEL',
      'MEALS',
      'SOFTWARE',
      'EQUIPMENT',
      'OTHER',
    ];
    if (!category || !validCats.includes(category)) {
      res.status(400).json({ error: 'Valid expense category is required.' });
      return;
    }
    if (!title?.trim()) {
      res.status(400).json({ error: 'Expense title is required.' });
      return;
    }
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 500000) {
      res.status(400).json({ error: 'Expense amount must be a positive number.' });
      return;
    }
    const dateVal =
      typeof expenseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expenseDate)
        ? expenseDate
        : getLocalDateStr();

    const claim = {
      id: `exp_${Date.now()}`,
      employeeId: user.id,
      employeeName: user.fullName,
      employeeCode: user.employeeCode,
      department: user.department,
      category,
      title: title.trim().slice(0, 100),
      amount: Math.round(numericAmount),
      currency: user.salary.currency || 'INR',
      expenseDate: dateVal,
      notes: typeof notes === 'string' ? notes.trim().slice(0, 300) : '',
      status: 'PENDING' as const,
      reviewedBy: null,
      createdAt: new Date().toISOString(),
    };
    db.expenses.unshift(claim);
    saveDb(db);
    res.status(201).json({ expense: claim });
  });

  app.patch(
    '/api/expenses/:id',
    requireAuth,
    requireHrOrAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.expenses.findIndex((e) => e.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Expense claim not found.' });
        return;
      }
      const { status } = req.body as { status?: 'APPROVED' | 'REJECTED' };
      if (status !== 'APPROVED' && status !== 'REJECTED') {
        res.status(400).json({ error: 'Status must be APPROVED or REJECTED.' });
        return;
      }
      db.expenses[idx] = {
        ...db.expenses[idx],
        status,
        reviewedBy: req.currentUser!.fullName,
      };
      saveDb(db);
      res.json({ expense: db.expenses[idx] });
    }
  );

  // ==================== PERFORMANCE MANAGEMENT ====================
  app.get('/api/performance', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const canSeeAll = user.role === 'ADMIN' || user.role === 'HR';
    const items = canSeeAll
      ? db.goals
      : db.goals.filter((g) => g.employeeId === user.id);
    res.json({
      goals: [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    });
  });

  app.post('/api/performance', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const { employeeId, title, cycle } = req.body as {
      employeeId?: string;
      title?: string;
      cycle?: string;
    };
    if (!title?.trim()) {
      res.status(400).json({ error: 'Goal or OKR title is required.' });
      return;
    }
    const canAssign = user.role === 'ADMIN' || user.role === 'HR';
    const targetEmp =
      canAssign && employeeId
        ? db.employees.find((e) => e.id === employeeId && e.status === 'ACTIVE') || user
        : user;

    const goal = {
      id: `goal_${Date.now()}`,
      employeeId: targetEmp.id,
      employeeName: targetEmp.fullName,
      employeeCode: targetEmp.employeeCode,
      department: targetEmp.department,
      title: title.trim().slice(0, 140),
      cycle: (cycle || `Q4 ${new Date().getFullYear()}`).trim().slice(0, 30),
      progress: 0,
      status: 'ON_TRACK' as const,
      rating: null,
      managerFeedback: '',
      updatedAt: new Date().toISOString(),
    };
    db.goals.unshift(goal);
    saveDb(db);
    res.status(201).json({ goal });
  });

  app.patch('/api/performance/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const idx = db.goals.findIndex((g) => g.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Performance goal not found.' });
      return;
    }
    const existing = db.goals[idx];
    const isHrOrAdmin = user.role === 'ADMIN' || user.role === 'HR';
    if (!isHrOrAdmin && existing.employeeId !== user.id) {
      res.status(403).json({ error: 'Cannot modify another employee performance goal.' });
      return;
    }
    const { progress, status, rating, managerFeedback } = req.body as {
      progress?: number;
      status?: 'ON_TRACK' | 'AT_RISK' | 'COMPLETED';
      rating?: number | null;
      managerFeedback?: string;
    };

    const nextProgress =
      typeof progress === 'number' && Number.isFinite(progress)
        ? Math.min(100, Math.max(0, Math.round(progress)))
        : existing.progress;
    const nextStatus =
      status === 'ON_TRACK' || status === 'AT_RISK' || status === 'COMPLETED'
        ? status
        : nextProgress === 100
        ? 'COMPLETED'
        : existing.status;

    db.goals[idx] = {
      ...existing,
      progress: nextProgress,
      status: nextStatus,
      rating:
        isHrOrAdmin && typeof rating === 'number' && rating >= 1 && rating <= 5
          ? Math.round(rating)
          : existing.rating,
      managerFeedback:
        isHrOrAdmin && typeof managerFeedback === 'string'
          ? managerFeedback.trim().slice(0, 300)
          : existing.managerFeedback,
      updatedAt: new Date().toISOString(),
    };
    saveDb(db);
    res.json({ goal: db.goals[idx] });
  });

  // ==================== ENGAGEMENT ====================
  app.get('/api/engagement', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    res.json({
      kudos: [...db.kudos].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      polls: [...db.polls].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      announcements: db.announcements,
    });
  });

  app.post('/api/engagement/kudos', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const { toEmployeeId, badge, message } = req.body as {
      toEmployeeId?: string;
      badge?: string;
      message?: string;
    };
    const recipient = db.employees.find(
      (e) => e.id === toEmployeeId && e.status === 'ACTIVE'
    );
    if (!recipient) {
      res.status(404).json({ error: 'Selected colleague not found.' });
      return;
    }
    if (!message?.trim() || message.trim().length < 4) {
      res.status(400).json({ error: 'Please write a short appreciation note.' });
      return;
    }
    const post = {
      id: `kudo_${Date.now()}`,
      fromEmployeeId: user.id,
      fromName: user.fullName,
      toEmployeeId: recipient.id,
      toName: recipient.fullName,
      badge: (badge || 'Team Collaborator').trim().slice(0, 40),
      message: message.trim().slice(0, 300),
      createdAt: new Date().toISOString(),
    };
    db.kudos.unshift(post);
    saveDb(db);
    res.status(201).json({ post });
  });

  app.post(
    '/api/engagement/polls',
    requireAuth,
    requireHrOrAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const { question, options } = req.body as {
        question?: string;
        options?: string[];
      };
      const cleanOpts = Array.isArray(options)
        ? options.map((o) => String(o).trim()).filter(Boolean).slice(0, 5)
        : [];
      if (!question?.trim() || cleanOpts.length < 2) {
        res
          .status(400)
          .json({ error: 'Poll question and at least 2 options are required.' });
        return;
      }
      const poll = {
        id: `poll_${Date.now()}`,
        question: question.trim().slice(0, 140),
        options: cleanOpts.map((label, idx) => ({
          id: `opt_${Date.now()}_${idx}`,
          label: label.slice(0, 60),
          votes: 0,
        })),
        votedEmployeeIds: [],
        createdAt: new Date().toISOString(),
      };
      db.polls.unshift(poll);
      saveDb(db);
      res.status(201).json({ poll });
    }
  );

  app.post('/api/engagement/polls/:id/vote', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const idx = db.polls.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Poll not found.' });
      return;
    }
    const poll = db.polls[idx];
    if (poll.votedEmployeeIds.includes(user.id)) {
      res.status(400).json({ error: 'You have already voted in this poll.' });
      return;
    }
    const { optionId } = req.body as { optionId?: string };
    const opt = poll.options.find((o) => o.id === optionId);
    if (!opt) {
      res.status(400).json({ error: 'Selected poll option not found.' });
      return;
    }
    opt.votes += 1;
    poll.votedEmployeeIds.push(user.id);
    saveDb(db);
    res.json({ poll });
  });

  // ==================== ASSET MANAGEMENT ====================
  app.get('/api/assets', requireAuth, requireHrOrAdmin, (req: AuthedRequest, res) => {
    const db = req.company!;
    res.json({ assets: db.assets });
  });

  app.post(
    '/api/assets',
    requireAuth,
    requireHrOrAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const { assetTag, name, category, serialNumber, assignedToId } = req.body as {
        assetTag?: string;
        name?: string;
        category?: AssetCategory;
        serialNumber?: string;
        assignedToId?: string | null;
      };
      const validCats: AssetCategory[] = [
        'LAPTOP',
        'MONITOR',
        'MOBILE',
        'ACCESS_CARD',
        'OTHER',
      ];
      if (!assetTag?.trim() || !name?.trim()) {
        res.status(400).json({ error: 'Asset tag and device name are required.' });
        return;
      }
      const assignee = assignedToId
        ? db.employees.find((e) => e.id === assignedToId && e.status === 'ACTIVE')
        : undefined;
      const asset = {
        id: `ast_${Date.now()}`,
        assetTag: assetTag.trim().toUpperCase().slice(0, 30),
        name: name.trim().slice(0, 100),
        category: category && validCats.includes(category) ? category : 'LAPTOP',
        serialNumber: (serialNumber || 'SN-PENDING').trim().slice(0, 40),
        assignedToId: assignee ? assignee.id : null,
        assignedToName: assignee ? assignee.fullName : null,
        status: assignee ? ('ASSIGNED' as const) : ('AVAILABLE' as const),
        assignedDate: assignee ? getLocalDateStr() : null,
      };
      db.assets.unshift(asset);
      saveDb(db);
      res.status(201).json({ asset });
    }
  );

  app.patch(
    '/api/assets/:id',
    requireAuth,
    requireHrOrAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.assets.findIndex((a) => a.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Asset not found.' });
        return;
      }
      const { assignedToId, status } = req.body as {
        assignedToId?: string | null;
        status?: 'ASSIGNED' | 'AVAILABLE' | 'MAINTENANCE';
      };
      const assignee = assignedToId
        ? db.employees.find((e) => e.id === assignedToId && e.status === 'ACTIVE')
        : undefined;

      let nextStatus = status || (assignee ? 'ASSIGNED' : 'AVAILABLE');
      if (nextStatus === 'AVAILABLE' || nextStatus === 'MAINTENANCE') {
        db.assets[idx] = {
          ...db.assets[idx],
          assignedToId: null,
          assignedToName: null,
          assignedDate: null,
          status: nextStatus,
        };
      } else {
        db.assets[idx] = {
          ...db.assets[idx],
          assignedToId: assignee ? assignee.id : db.assets[idx].assignedToId,
          assignedToName: assignee ? assignee.fullName : db.assets[idx].assignedToName,
          assignedDate: assignee ? getLocalDateStr() : db.assets[idx].assignedDate,
          status: assignee || db.assets[idx].assignedToId ? 'ASSIGNED' : 'AVAILABLE',
        };
      }
      saveDb(db);
      res.json({ asset: db.assets[idx] });
    }
  );

  // ==================== HELPDESK ====================
  app.get('/api/helpdesk', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const canSeeAll = user.role === 'ADMIN' || user.role === 'HR';
    const tickets = canSeeAll
      ? db.tickets
      : db.tickets.filter((t) => t.employeeId === user.id);
    res.json({
      tickets: [...tickets].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  });

  app.post('/api/helpdesk', requireAuth, (req: AuthedRequest, res) => {
    const db = req.company!;
    const user = req.currentUser!;
    const { category, priority, subject, description } = req.body as {
      category?: TicketCategory;
      priority?: 'LOW' | 'MEDIUM' | 'HIGH';
      subject?: string;
      description?: string;
    };
    const validCats: TicketCategory[] = [
      'IT_SUPPORT',
      'PAYROLL',
      'HR_POLICY',
      'FACILITIES',
    ];
    if (!subject?.trim() || !description?.trim()) {
      res.status(400).json({ error: 'Ticket subject and description are required.' });
      return;
    }
    const ticket = {
      id: `tkt_${Date.now()}`,
      ticketCode: `HD-${1050 + db.tickets.length}`,
      employeeId: user.id,
      employeeName: user.fullName,
      employeeCode: user.employeeCode,
      category: category && validCats.includes(category) ? category : 'IT_SUPPORT',
      priority:
        priority === 'LOW' || priority === 'HIGH' ? priority : ('MEDIUM' as const),
      subject: subject.trim().slice(0, 120),
      description: description.trim().slice(0, 500),
      status: 'OPEN' as const,
      resolutionNote: '',
      assignedTo:
        category === 'PAYROLL' || category === 'HR_POLICY'
          ? 'People Operations Desk'
          : 'IT & Facilities Desk',
      createdAt: new Date().toISOString(),
    };
    db.tickets.unshift(ticket);
    saveDb(db);
    res.status(201).json({ ticket });
  });

  app.patch(
    '/api/helpdesk/:id',
    requireAuth,
    requireHrOrAdmin,
    (req: AuthedRequest, res) => {
      const db = req.company!;
      const idx = db.tickets.findIndex((t) => t.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Helpdesk ticket not found.' });
        return;
      }
      const { status, resolutionNote } = req.body as {
        status?: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
        resolutionNote?: string;
      };
      if (status !== 'OPEN' && status !== 'IN_PROGRESS' && status !== 'RESOLVED') {
        res.status(400).json({ error: 'Valid ticket status required.' });
        return;
      }
      db.tickets[idx] = {
        ...db.tickets[idx],
        status,
        resolutionNote:
          typeof resolutionNote === 'string'
            ? resolutionNote.trim().slice(0, 300)
            : db.tickets[idx].resolutionNote,
      };
      saveDb(db);
      res.json({ ticket: db.tickets[idx] });
    }
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'API route not found.',
    });
  });

  return app;
}
