import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import type {
  Announcement,
  AttendanceRecord,
  Candidate,
  CompanyAsset,
  Department,
  EngagementPoll,
  ExpenseClaim,
  Gender,
  HelpdeskTicket,
  Holiday,
  JobOpening,
  LeaveAllocation,
  LeaveRequest,
  LevelLeavePolicy,
  OfficeBranch,
  OfficeSettings,
  PerformanceGoal,
  PortalRegistrationConfirmation,
  PrivateEmployee,
  PublicEmployee,
  RecognitionPost,
  Role,
  SalaryStructure,
  TodayPresenceStatus,
  WfhRequest,
  WorkMode,
} from '../src/types.ts';

export interface StoredEmployee {
  id: string;
  employeeCode: string;
  passwordHash: string;
  passwordVault?: string;
  tokenVersion?: number;
  fullName: string;
  email: string;
  personalEmail: string;
  phone: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  bloodGroup: string;
  gender?: Gender;
  nationality?: string;
  address: string;
  panNumber?: string;
  aadhaarNumber?: string;
  department: string;
  level?: string;
  designation: string;
  role: Role;
  reportingManagerId: string | null;
  officeBranch: string;
  joiningDate: string;
  avatarUrl: string;
  workMode: WorkMode;
  isWfhExempt: boolean;
  shiftName: string;
  shiftStartTime: string;
  shiftEndTime: string;
  status: 'ACTIVE' | 'INACTIVE';
  salary: SalaryStructure;
  leaveOverride?: LeaveAllocation | null;
  editedSharedFields?: string[];
}

export interface DatabaseState {
  id: string;
  companyCode: string;
  settings: OfficeSettings;
  employees: StoredEmployee[];
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  wfhRequests: WfhRequest[];
  departments: Department[];
  levelLeavePolicies: LevelLeavePolicy[];
  branches: OfficeBranch[];
  holidays: Holiday[];
  announcements: Announcement[];
  jobs: JobOpening[];
  candidates: Candidate[];
  expenses: ExpenseClaim[];
  goals: PerformanceGoal[];
  kudos: RecognitionPost[];
  polls: EngagementPoll[];
  assets: CompanyAsset[];
  tickets: HelpdeskTicket[];
  portalConfirmations?: PortalRegistrationConfirmation[];
}

export interface MultiCompanyStore {
  companies: DatabaseState[];
}

const IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
);
const DATABASE_URL =
  process.env.DATABASE_URL?.trim() ||
  process.env.POSTGRES_URL?.trim() ||
  process.env.POSTGRES_PRISMA_URL?.trim() ||
  '';
const DATA_DIR = IS_SERVERLESS
  ? '/tmp/myhr-data'
  : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'myhr-db.json');
const VAULT_KEY_FILE = path.join(DATA_DIR, '.vault-key');
const SESSION_SECRET_FILE = path.join(DATA_DIR, '.session-secret');

export function isPostgresConfigured(): boolean {
  return Boolean(DATABASE_URL);
}

export function isServerlessRuntime(): boolean {
  return IS_SERVERLESS;
}

interface DbRequestContext {
  dirtyCompanyIds: Set<string>;
  flushed: boolean;
}

const dbRequestStorage = new AsyncLocalStorage<DbRequestContext>();
const localAdminResetStore = new Map<
  string,
  { codeHash: string; expiresAt: number; attempts: number }
>();

let pgPool: pg.Pool | null = null;
let pgInitPromise: Promise<void> | null = null;
let runtimeSessionSecret: string | null = null;
let runtimeVaultKeyHex: string | null = null;

function isSupabaseHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h.endsWith('.supabase.co') ||
    h.endsWith('.supabase.com') ||
    h.endsWith('.pooler.supabase.com')
  );
}

function getPgPool(): pg.Pool {
  if (pgPool) return pgPool;
  let connectionString = DATABASE_URL;
  const customCa = process.env.DATABASE_CA_CERT?.trim().replace(/\\n/g, '\n');
  let useSsl: boolean | { rejectUnauthorized: boolean; ca?: string } = customCa
    ? { rejectUnauthorized: true, ca: customCa }
    : { rejectUnauthorized: true };

  try {
    const parsed = new URL(DATABASE_URL);
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    const isLocalHost =
      parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    const isSupabase = isSupabaseHost(parsed.hostname);

    if (sslMode === 'disable' || isLocalHost) {
      useSsl = false;
    } else if (
      !customCa &&
      isSupabase &&
      sslMode !== 'verify-full' &&
      sslMode !== 'verify-ca'
    ) {
      // Supabase pooler/direct endpoints present Supabase's custom CA chain
      // unless DATABASE_CA_CERT is supplied. Strip sslmode so pg-connection-string
      // does not override the explicit ssl options below.
      parsed.searchParams.delete('sslmode');
      parsed.searchParams.delete('supa');
      connectionString = parsed.toString();
      useSsl = { rejectUnauthorized: false };
    } else if (customCa) {
      parsed.searchParams.delete('sslmode');
      connectionString = parsed.toString();
      useSsl = { rejectUnauthorized: true, ca: customCa };
    }
  } catch {
    // Keep verified TLS by default
  }

  pgPool = new pg.Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    ssl: useSsl,
  });
  return pgPool;
}

export function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) {
    return envSecret;
  }
  if (runtimeSessionSecret) {
    return runtimeSessionSecret;
  }
  if (DATABASE_URL) {
    runtimeSessionSecret = crypto.randomBytes(32).toString('hex');
    return runtimeSessionSecret;
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  if (fs.existsSync(SESSION_SECRET_FILE)) {
    try {
      fs.chmodSync(SESSION_SECRET_FILE, 0o600);
    } catch {
      // ignore chmod errors on unsupported filesystems
    }
    const raw = fs.readFileSync(SESSION_SECRET_FILE, 'utf-8').trim();
    if (/^[0-9a-f]{64}$/i.test(raw)) {
      runtimeSessionSecret = raw;
      return raw;
    }
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SESSION_SECRET_FILE, generated, { mode: 0o600 });
  runtimeSessionSecret = generated;
  return generated;
}

function getVaultKey(): Buffer {
  const envKey = process.env.PASSWORD_VAULT_KEY?.trim();
  if (envKey) {
    return crypto.createHash('sha256').update(envKey).digest();
  }
  if (runtimeVaultKeyHex) {
    return Buffer.from(runtimeVaultKeyHex, 'hex');
  }
  if (DATABASE_URL) {
    runtimeVaultKeyHex = crypto.randomBytes(32).toString('hex');
    return Buffer.from(runtimeVaultKeyHex, 'hex');
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  if (fs.existsSync(VAULT_KEY_FILE)) {
    try {
      fs.chmodSync(VAULT_KEY_FILE, 0o600);
    } catch {
      // ignore chmod errors on unsupported filesystems
    }
    const raw = fs.readFileSync(VAULT_KEY_FILE, 'utf-8').trim();
    if (/^[0-9a-f]{64}$/i.test(raw)) {
      runtimeVaultKeyHex = raw;
      return Buffer.from(raw, 'hex');
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(VAULT_KEY_FILE, generated.toString('hex'), { mode: 0o600 });
  runtimeVaultKeyHex = generated.toString('hex');
  return generated;
}

export function encryptPasswordVault(password: string): string {
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(password, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptPasswordVault(vault?: string): string | null {
  if (!vault) return null;
  const parts = vault.split(':');
  if (parts.length !== 3) return null;
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const key = getVaultKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf-8');
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto
    .scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 })
    .toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derivedBuffer = crypto.scryptSync(password, salt, 64, {
    N: 16384,
    r: 8,
    p: 1,
  });
  if (keyBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
}

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function getLocalDateStr(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTimeStr(date = new Date()): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function parseTimeMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function buildSeedAttendance(employees: StoredEmployee[]): AttendanceRecord[] {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const todayDay = now.getDate();
  const records: AttendanceRecord[] = [];

  for (let day = 1; day < todayDay; day++) {
    const dt = new Date(year, month, day);
    const dow = dt.getDay();
    if (dow === 0 || dow === 6) continue;
    const dateStr = getLocalDateStr(dt);

    employees.forEach((emp, idx) => {
      if (emp.status !== 'ACTIVE') return;
      const seedKey = (day * 7 + idx * 3) % 15;

      if (emp.isWfhExempt) {
        records.push({
          id: `att_${emp.id}_${dateStr}`,
          employeeId: emp.id,
          date: dateStr,
          checkInTime: '09:24',
          checkOutTime: '18:35',
          status: 'WFH',
          checkInLat: null,
          checkInLng: null,
          distanceMeters: null,
          isWfh: true,
          lateMinutes: 0,
          workHours: 9.1,
          notes: 'Approved remote engineering shift',
        });
        return;
      }

      if (seedKey === 2) {
        records.push({
          id: `att_${emp.id}_${dateStr}`,
          employeeId: emp.id,
          date: dateStr,
          checkInTime: null,
          checkOutTime: null,
          status: 'ABSENT',
          checkInLat: null,
          checkInLng: null,
          distanceMeters: null,
          isWfh: false,
          lateMinutes: 0,
          workHours: 0,
          notes: 'Unplanned absence / no punch recorded',
        });
      } else if (seedKey === 5 || seedKey === 11) {
        const lateMins = 18 + (idx * 7);
        const totalMins = 9 * 60 + 45 + lateMins;
        const hh = String(Math.floor(totalMins / 60)).padStart(2, '0');
        const mm = String(totalMins % 60).padStart(2, '0');
        records.push({
          id: `att_${emp.id}_${dateStr}`,
          employeeId: emp.id,
          date: dateStr,
          checkInTime: `${hh}:${mm}`,
          checkOutTime: '18:50',
          status: 'LATE',
          checkInLat: 12.9716,
          checkInLng: 77.5946,
          distanceMeters: 11,
          isWfh: false,
          lateMinutes: lateMins,
          workHours: Number((8.8 - lateMins / 60).toFixed(1)),
          notes: `Checked in ${lateMins}m after 09:45 cutoff`,
        });
      } else if (seedKey === 9 && emp.role !== 'ADMIN') {
        records.push({
          id: `att_${emp.id}_${dateStr}`,
          employeeId: emp.id,
          date: dateStr,
          checkInTime: null,
          checkOutTime: null,
          status: 'LEAVE',
          checkInLat: null,
          checkInLng: null,
          distanceMeters: null,
          isWfh: false,
          lateMinutes: 0,
          workHours: 0,
          notes: 'Approved casual leave',
        });
      } else {
        const minOffset = 15 + ((day + idx * 4) % 24);
        records.push({
          id: `att_${emp.id}_${dateStr}`,
          employeeId: emp.id,
          date: dateStr,
          checkInTime: `09:${String(minOffset).padStart(2, '0')}`,
          checkOutTime: '18:36',
          status: 'PRESENT',
          checkInLat: 12.9716,
          checkInLng: 77.5946,
          distanceMeters: 8 + ((day + idx) % 14),
          isWfh: false,
          lateMinutes: 0,
          workHours: 9.0,
          notes: 'In-office verified punch',
        });
      }
    });
  }
  return records;
}

function createInitialState(): DatabaseState {
  const employees: StoredEmployee[] = [
    {
      id: 'emp_admin_001',
      employeeCode: 'ADMIN-001',
      passwordHash: '',
      fullName: 'Arjun Mehta',
      email: 'arjun.mehta@myhr.company',
      personalEmail: 'arjun.personal@example.com',
      phone: '+91 98450 11220',
      emergencyContactName: 'Priya Mehta',
      emergencyContactPhone: '+91 98450 11221',
      bloodGroup: 'O+',
      address: '42 Indiranagar 100ft Rd, Bengaluru 560038',
      department: 'Executive & Operations',
      designation: 'Director of Operations',
      role: 'ADMIN',
      reportingManagerId: null,
      officeBranch: 'Bengaluru HQ — Nexus Tower',
      joiningDate: '2022-03-14',
      avatarUrl: '/src/assets/images/avatar_admin_1797263256578.jpg',
      workMode: 'ONSITE',
      isWfhExempt: false,
      shiftName: 'General Day Shift',
      shiftStartTime: '09:30',
      shiftEndTime: '18:30',
      status: 'ACTIVE',
      salary: {
        basic: 115000,
        hra: 46000,
        specialAllowance: 38000,
        conveyance: 5000,
        pfDeduction: 13800,
        professionalTax: 200,
        tds: 24500,
        bankName: 'HDFC Corporate Bank',
        accountLast4: '8841',
        panMasked: 'ABCPM****K',
        uanNumber: '100948271102',
        currency: 'INR',
      },
    },
    {
      id: 'emp_1001',
      employeeCode: 'EMP-1001',
      passwordHash: '',
      fullName: 'Ananya Iyer',
      email: 'ananya.iyer@myhr.company',
      personalEmail: 'ananya.iyer@example.com',
      phone: '+91 99001 44510',
      emergencyContactName: 'Karthik Iyer',
      emergencyContactPhone: '+91 99001 44511',
      bloodGroup: 'A+',
      address: '18 Koramangala 4th Block, Bengaluru 560034',
      department: 'Engineering',
      designation: 'Staff Engineering Lead',
      role: 'EMPLOYEE',
      reportingManagerId: 'emp_admin_001',
      officeBranch: 'Bengaluru HQ — Nexus Tower',
      joiningDate: '2023-01-09',
      avatarUrl: '/src/assets/images/avatar_emp_1_1797263256763.jpg',
      workMode: 'HYBRID',
      isWfhExempt: false,
      shiftName: 'General Day Shift',
      shiftStartTime: '09:30',
      shiftEndTime: '18:30',
      status: 'ACTIVE',
      salary: {
        basic: 88000,
        hra: 35200,
        specialAllowance: 29000,
        conveyance: 3200,
        pfDeduction: 10560,
        professionalTax: 200,
        tds: 16200,
        bankName: 'ICICI Bank',
        accountLast4: '3094',
        panMasked: 'AFZPI****M',
        uanNumber: '100948271148',
        currency: 'INR',
      },
    },
    {
      id: 'emp_1002',
      employeeCode: 'EMP-1002',
      passwordHash: '',
      fullName: 'Vikram Sethi',
      email: 'vikram.sethi@myhr.company',
      personalEmail: 'vikram.sethi@example.com',
      phone: '+91 98860 77812',
      emergencyContactName: 'Neha Sethi',
      emergencyContactPhone: '+91 98860 77813',
      bloodGroup: 'B+',
      address: '714 HSR Layout Sector 2, Bengaluru 560102',
      department: 'Product & Design',
      designation: 'Principal Product Designer',
      role: 'EMPLOYEE',
      reportingManagerId: 'emp_admin_001',
      officeBranch: 'Bengaluru HQ — Nexus Tower',
      joiningDate: '2023-06-05',
      avatarUrl: '/src/assets/images/avatar_emp_2_1797263258087.jpg',
      workMode: 'ONSITE',
      isWfhExempt: false,
      shiftName: 'General Day Shift',
      shiftStartTime: '09:30',
      shiftEndTime: '18:30',
      status: 'ACTIVE',
      salary: {
        basic: 74000,
        hra: 29600,
        specialAllowance: 22400,
        conveyance: 3000,
        pfDeduction: 8880,
        professionalTax: 200,
        tds: 11400,
        bankName: 'Axis Bank',
        accountLast4: '5129',
        panMasked: 'BGHPS****R',
        uanNumber: '100948271204',
        currency: 'INR',
      },
    },
    {
      id: 'emp_1003',
      employeeCode: 'EMP-1003',
      passwordHash: '',
      fullName: 'Meera Nair',
      email: 'meera.nair@myhr.company',
      personalEmail: 'meera.nair@example.com',
      phone: '+91 97410 33091',
      emergencyContactName: 'Suresh Nair',
      emergencyContactPhone: '+91 97410 33092',
      bloodGroup: 'AB+',
      address: '92 Jayanagar 3rd Block, Bengaluru 560011',
      department: 'People Operations',
      designation: 'People Operations & HR Manager',
      role: 'HR',
      reportingManagerId: 'emp_admin_001',
      officeBranch: 'Bengaluru HQ — Nexus Tower',
      joiningDate: '2022-11-21',
      avatarUrl: '/src/assets/images/avatar_emp_3_1797263257470.jpg',
      workMode: 'ONSITE',
      isWfhExempt: false,
      shiftName: 'General Day Shift',
      shiftStartTime: '09:30',
      shiftEndTime: '18:30',
      status: 'ACTIVE',
      salary: {
        basic: 68000,
        hra: 27200,
        specialAllowance: 19500,
        conveyance: 3000,
        pfDeduction: 8160,
        professionalTax: 200,
        tds: 9600,
        bankName: 'HDFC Corporate Bank',
        accountLast4: '7710',
        panMasked: 'CDKPN****T',
        uanNumber: '100948271269',
        currency: 'INR',
      },
    },
    {
      id: 'emp_1004',
      employeeCode: 'EMP-1004',
      passwordHash: '',
      fullName: 'Rohan Kulkarni',
      email: 'rohan.kulkarni@myhr.company',
      personalEmail: 'rohan.k@example.com',
      phone: '+91 98201 66401',
      emergencyContactName: 'Sneha Kulkarni',
      emergencyContactPhone: '+91 98201 66402',
      bloodGroup: 'O-',
      address: '15 Baner High Street, Pune 411045',
      department: 'Engineering',
      designation: 'Cloud Infrastructure Engineer',
      role: 'EMPLOYEE',
      reportingManagerId: 'emp_1001',
      officeBranch: 'Remote — Pune Hub',
      joiningDate: '2024-02-12',
      avatarUrl: '/src/assets/images/avatar_emp_4_1797263257423.jpg',
      workMode: 'WFH',
      isWfhExempt: true,
      shiftName: 'General Day Shift',
      shiftStartTime: '09:30',
      shiftEndTime: '18:30',
      status: 'ACTIVE',
      salary: {
        basic: 64000,
        hra: 25600,
        specialAllowance: 18400,
        conveyance: 2400,
        pfDeduction: 7680,
        professionalTax: 200,
        tds: 8200,
        bankName: 'Kotak Mahindra Bank',
        accountLast4: '9432',
        panMasked: 'DJKPK****L',
        uanNumber: '100948271311',
        currency: 'INR',
      },
    },
  ];

  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const nextDay = String(Math.min(28, today.getDate() + 2)).padStart(2, '0');
  const nextDayEnd = String(Math.min(28, today.getDate() + 3)).padStart(2, '0');

  return {
    id: 'comp_myhr',
    companyCode: 'MYHR',
    settings: {
      companyCode: 'MYHR',
      companyName: 'MyHR Workforce Systems',
      logoUrl: '',
      tagline: 'Unified People, Attendance & Payroll Workspace',
      legalName: 'MyHR Workforce Systems Pvt. Ltd.',
      companyType: 'Private Limited',
      industry: 'Enterprise HR & Payroll Software',
      foundedYear: '2021',
      website: 'https://myhr.example.com',
      supportEmail: 'hr@myhr.example.com',
      contactPhone: '+91 80 4123 9000',
      cinNumber: 'U72900KA2021PTC145820',
      gstNumber: '29AABCM1234F1Z5',
      companyPanNumber: 'AABCM1234F',
      tanNumber: 'BLRM12345E',
      aboutCompany:
        'MyHR builds unified workforce, attendance, geofenced time-office, and statutory payroll systems for modern distributed teams.',
      headquartersName: 'Bengaluru HQ — Nexus Tower',
      address: 'Level 4, Nexus Tech Park, MG Road, Bengaluru 560001',
      latitude: 12.9716,
      longitude: 77.5946,
      radiusMeters: 25,
      shiftStartTime: '09:30',
      lateCutoffTime: '09:45',
      shiftEndTime: '18:30',
      workingDays: [1, 2, 3, 4, 5],
    },
    employees,
    attendance: buildSeedAttendance(employees),
    leaveRequests: [
      {
        id: 'lv_101',
        employeeId: 'emp_1002',
        employeeName: 'Vikram Sethi',
        employeeCode: 'EMP-1002',
        department: 'Product & Design',
        leaveType: 'CASUAL',
        startDate: `${y}-${m}-${nextDay}`,
        endDate: `${y}-${m}-${nextDayEnd}`,
        days: 2,
        isHalfDay: false,
        reason: 'Family travel out of city; design handoff completed ahead of sprint.',
        status: 'PENDING',
        reviewedBy: null,
        reviewNote: '',
        createdAt: new Date(Date.now() - 86400000).toISOString(),
      },
      {
        id: 'lv_102',
        employeeId: 'emp_1001',
        employeeName: 'Ananya Iyer',
        employeeCode: 'EMP-1001',
        department: 'Engineering',
        leaveType: 'SICK',
        startDate: `${y}-${m}-04`,
        endDate: `${y}-${m}-04`,
        days: 1,
        isHalfDay: false,
        reason: 'Dental procedure & rest advised.',
        status: 'APPROVED',
        reviewedBy: 'Arjun Mehta',
        reviewNote: 'Approved. Take care.',
        createdAt: new Date(Date.now() - 6 * 86400000).toISOString(),
      },
    ],
    wfhRequests: [
      {
        id: 'wfh_201',
        employeeId: 'emp_1001',
        employeeName: 'Ananya Iyer',
        employeeCode: 'EMP-1001',
        department: 'Engineering',
        startDate: `${y}-${m}-${nextDay}`,
        endDate: `${y}-${m}-${nextDay}`,
        reason: 'Deep architecture review & broadband technician visit at home.',
        status: 'PENDING',
        reviewedBy: null,
        reviewNote: '',
        createdAt: new Date(Date.now() - 43200000).toISOString(),
      },
    ],
    departments: [
      {
        id: 'dept_exec',
        name: 'Executive & Operations',
        code: 'OPS',
        headEmployeeId: 'emp_admin_001',
        headName: 'Arjun Mehta',
        level: 'Level 5',
        wing: 'North Wing',
        floorZone: 'Level 5 · North Wing',
        description: 'Company governance, facility operations, security, and IT infrastructure.',
      },
      {
        id: 'dept_eng',
        name: 'Engineering',
        code: 'ENG',
        headEmployeeId: 'emp_1001',
        headName: 'Ananya Iyer',
        level: 'Level 4',
        wing: 'East Bay',
        floorZone: 'Level 4 · East Bay',
        description: 'Core platform architecture, backend APIs, cloud reliability, and QA.',
      },
      {
        id: 'dept_des',
        name: 'Product & Design',
        code: 'DSN',
        headEmployeeId: 'emp_1002',
        headName: 'Vikram Sethi',
        level: 'Level 4',
        wing: 'Studio West',
        floorZone: 'Level 4 · Studio West',
        description: 'Product strategy, UX systems, visual design, and customer research.',
      },
      {
        id: 'dept_hr',
        name: 'People Operations',
        code: 'HR',
        headEmployeeId: 'emp_1003',
        headName: 'Meera Nair',
        level: 'Level 3',
        wing: 'Atrium Suite',
        floorZone: 'Level 3 · Atrium Suite',
        description: 'Talent onboarding, payroll compliance, attendance policies, and culture.',
      },
    ],
    levelLeavePolicies: [
      { level: 'Level 5', casualTotal: 15, sickTotal: 10, earnedTotal: 20 },
      { level: 'Level 4', casualTotal: 12, sickTotal: 8, earnedTotal: 18 },
      { level: 'Level 3', casualTotal: 12, sickTotal: 8, earnedTotal: 15 },
    ],
    branches: [
      {
        id: 'br_blr',
        name: 'Bengaluru HQ — Nexus Tower',
        city: 'Bengaluru',
        address: 'Level 4, Nexus Tech Park, MG Road, Bengaluru 560001',
        capacity: 120,
        facilities: ['Biometric & GPS Zone (25m)', 'Conference Suites', 'Cafeteria', 'Quiet Pods'],
        isHeadquarters: true,
      },
      {
        id: 'br_pune',
        name: 'Remote — Pune Hub',
        city: 'Pune',
        address: 'Co-working Flex Desk, Baner High Street, Pune 411045',
        capacity: 24,
        facilities: ['WFH Approved Zone', 'Monthly Meetup Lounge', 'High-Speed Fiber'],
        isHeadquarters: false,
      },
    ],
    holidays: [
      { id: 'hol_1', date: `${y}-01-26`, name: 'Republic Day', type: 'NATIONAL' },
      { id: 'hol_2', date: `${y}-05-01`, name: 'Labour Day', type: 'NATIONAL' },
      { id: 'hol_3', date: `${y}-08-15`, name: 'Independence Day', type: 'NATIONAL' },
      { id: 'hol_4', date: `${y}-10-02`, name: 'Gandhi Jayanti', type: 'NATIONAL' },
      { id: 'hol_5', date: `${y}-12-25`, name: 'Christmas Day', type: 'COMPANY' },
      { id: 'hol_6', date: `${y + 1}-01-01`, name: 'New Year Day', type: 'COMPANY' },
    ],
    announcements: [
      {
        id: 'ann_1',
        title: 'Geofenced Attendance Policy (25m Premises Circle)',
        body: 'In-office employees must clock in and out within the 25-meter campus perimeter. Approved WFH staff and remote engineers have the geofence requirement automatically waived.',
        category: 'POLICY',
        authorName: 'Meera Nair',
        createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
      },
      {
        id: 'ann_2',
        title: 'Monthly Payroll & Salary Slip Cycle',
        body: 'December payroll registers close on the 28th. Verified salary slips are available in PDF format under My Finances.',
        category: 'PAYROLL',
        authorName: 'Arjun Mehta',
        createdAt: new Date(Date.now() - 86400000).toISOString(),
      },
    ],
    jobs: [
      {
        id: 'job_1',
        title: 'Senior Full-Stack Engineer',
        department: 'Engineering',
        location: 'Bengaluru HQ — Nexus Tower',
        employmentType: 'FULL_TIME',
        openings: 2,
        status: 'OPEN',
        createdAt: new Date(Date.now() - 10 * 86400000).toISOString(),
      },
      {
        id: 'job_2',
        title: 'Product Designer — Design Systems',
        department: 'Product & Design',
        location: 'Bengaluru HQ (Hybrid)',
        employmentType: 'FULL_TIME',
        openings: 1,
        status: 'OPEN',
        createdAt: new Date(Date.now() - 6 * 86400000).toISOString(),
      },
      {
        id: 'job_3',
        title: 'Talent Acquisition Specialist',
        department: 'People Operations',
        location: 'Remote — Pune Hub',
        employmentType: 'CONTRACT',
        openings: 1,
        status: 'OPEN',
        createdAt: new Date(Date.now() - 4 * 86400000).toISOString(),
      },
    ],
    candidates: [
      {
        id: 'cand_1',
        jobId: 'job_1',
        jobTitle: 'Senior Full-Stack Engineer',
        fullName: 'Siddharth Rao',
        email: 'siddharth.rao@example.com',
        experienceYears: 6,
        stage: 'INTERVIEW',
        notes: 'Strong TypeScript & distributed systems background; system design round scheduled.',
        appliedAt: new Date(Date.now() - 5 * 86400000).toISOString(),
      },
      {
        id: 'cand_2',
        jobId: 'job_2',
        jobTitle: 'Product Designer — Design Systems',
        fullName: 'Kavya Deshmukh',
        email: 'kavya.d@example.com',
        experienceYears: 4,
        stage: 'OFFER',
        notes: 'Portfolio walkthrough approved by Vikram; offer letter sent.',
        appliedAt: new Date(Date.now() - 7 * 86400000).toISOString(),
      },
      {
        id: 'cand_3',
        jobId: 'job_1',
        jobTitle: 'Senior Full-Stack Engineer',
        fullName: 'Nikhil Verma',
        email: 'nikhil.v@example.com',
        experienceYears: 5,
        stage: 'SCREENING',
        notes: 'HR initial call completed; awaiting coding assessment.',
        appliedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
    ],
    expenses: [
      {
        id: 'exp_1',
        employeeId: 'emp_1001',
        employeeName: 'Ananya Iyer',
        employeeCode: 'EMP-1001',
        department: 'Engineering',
        category: 'SOFTWARE',
        title: 'Cloud Monitoring Annual Add-on',
        amount: 6800,
        currency: 'INR',
        expenseDate: `${y}-${m}-05`,
        notes: 'Production APM license renewal for Q4 release.',
        status: 'APPROVED',
        reviewedBy: 'Arjun Mehta',
        createdAt: new Date(Date.now() - 4 * 86400000).toISOString(),
      },
      {
        id: 'exp_2',
        employeeId: 'emp_1002',
        employeeName: 'Vikram Sethi',
        employeeCode: 'EMP-1002',
        department: 'Product & Design',
        category: 'TRAVEL',
        title: 'Client Workshop Cab & Airport Transfer',
        amount: 2450,
        currency: 'INR',
        expenseDate: `${y}-${m}-09`,
        notes: 'Round-trip airport transit for enterprise UX research session.',
        status: 'PENDING',
        reviewedBy: null,
        createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
      {
        id: 'exp_3',
        employeeId: 'emp_1004',
        employeeName: 'Rohan Kulkarni',
        employeeCode: 'EMP-1004',
        department: 'Engineering',
        category: 'EQUIPMENT',
        title: 'Ergonomic Laptop Stand & USB-C Hub',
        amount: 4200,
        currency: 'INR',
        expenseDate: `${y}-${m}-10`,
        notes: 'Remote workstation ergonomics reimbursement.',
        status: 'PENDING',
        reviewedBy: null,
        createdAt: new Date(Date.now() - 86400000).toISOString(),
      },
    ],
    goals: [
      {
        id: 'goal_1',
        employeeId: 'emp_1001',
        employeeName: 'Ananya Iyer',
        employeeCode: 'EMP-1001',
        department: 'Engineering',
        title: 'Reduce API p95 latency under 120ms across core endpoints',
        cycle: `Q4 ${y}`,
        progress: 80,
        status: 'ON_TRACK',
        rating: 5,
        managerFeedback: 'Consistent weekly benchmark improvements and solid observability rollout.',
        updatedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
      {
        id: 'goal_2',
        employeeId: 'emp_1002',
        employeeName: 'Vikram Sethi',
        employeeCode: 'EMP-1002',
        department: 'Product & Design',
        title: 'Ship unified MyHR Design Tokens & Accessibility Audit',
        cycle: `Q4 ${y}`,
        progress: 100,
        status: 'COMPLETED',
        rating: 5,
        managerFeedback: 'Delivered ahead of schedule with WCAG AA compliance across modules.',
        updatedAt: new Date(Date.now() - 5 * 86400000).toISOString(),
      },
      {
        id: 'goal_3',
        employeeId: 'emp_1004',
        employeeName: 'Rohan Kulkarni',
        employeeCode: 'EMP-1004',
        department: 'Engineering',
        title: 'Automate Zero-Downtime Multi-Region Backup Pipelines',
        cycle: `Q4 ${y}`,
        progress: 55,
        status: 'ON_TRACK',
        rating: null,
        managerFeedback: '',
        updatedAt: new Date(Date.now() - 86400000).toISOString(),
      },
    ],
    kudos: [
      {
        id: 'kudo_1',
        fromEmployeeId: 'emp_admin_001',
        fromName: 'Arjun Mehta',
        toEmployeeId: 'emp_1001',
        toName: 'Ananya Iyer',
        badge: 'Execution Excellence',
        message: 'Thank you for leading the weekend infrastructure migration with zero customer downtime.',
        createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
      {
        id: 'kudo_2',
        fromEmployeeId: 'emp_1003',
        fromName: 'Meera Nair',
        toEmployeeId: 'emp_1002',
        toName: 'Vikram Sethi',
        badge: 'Team Collaborator',
        message: 'Huge appreciation for turning around the onboarding handbook visuals in record time.',
        createdAt: new Date(Date.now() - 4 * 86400000).toISOString(),
      },
    ],
    polls: [
      {
        id: 'poll_1',
        question: 'Preferred cadence for Q1 Engineering & Design Townhall?',
        options: [
          { id: 'opt_1', label: 'Bi-weekly Friday 4 PM', votes: 3 },
          { id: 'opt_2', label: 'Monthly First Thursday', votes: 2 },
          { id: 'opt_3', label: 'Async Video + Live Q&A', votes: 1 },
        ],
        votedEmployeeIds: ['emp_admin_001', 'emp_1003'],
        createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
      },
    ],
    assets: [
      {
        id: 'ast_1',
        assetTag: 'MYHR-LPT-014',
        name: 'MacBook Pro 14" M3 Pro (32GB)',
        category: 'LAPTOP',
        serialNumber: 'C02YM4A9LVDL',
        assignedToId: 'emp_1001',
        assignedToName: 'Ananya Iyer',
        status: 'ASSIGNED',
        assignedDate: '2023-01-10',
      },
      {
        id: 'ast_2',
        assetTag: 'MYHR-MON-022',
        name: 'Dell UltraSharp 27" 4K USB-C Hub',
        category: 'MONITOR',
        serialNumber: 'DL-27U-88421',
        assignedToId: 'emp_1002',
        assignedToName: 'Vikram Sethi',
        status: 'ASSIGNED',
        assignedDate: '2023-06-06',
      },
      {
        id: 'ast_3',
        assetTag: 'MYHR-LPT-031',
        name: 'ThinkPad X1 Carbon Gen 11',
        category: 'LAPTOP',
        serialNumber: 'PF-4920X1-99',
        assignedToId: null,
        assignedToName: null,
        status: 'AVAILABLE',
        assignedDate: null,
      },
      {
        id: 'ast_4',
        assetTag: 'MYHR-ACC-009',
        name: 'Nexus Tower NFC Smart Access Card',
        category: 'ACCESS_CARD',
        serialNumber: 'NFC-40912',
        assignedToId: 'emp_1003',
        assignedToName: 'Meera Nair',
        status: 'ASSIGNED',
        assignedDate: '2022-11-22',
      },
    ],
    tickets: [
      {
        id: 'tkt_1',
        ticketCode: 'HD-1041',
        employeeId: 'emp_1004',
        employeeName: 'Rohan Kulkarni',
        employeeCode: 'EMP-1004',
        category: 'IT_SUPPORT',
        priority: 'HIGH',
        subject: 'Staging VPN Certificate Renewal',
        description: 'My corporate VPN profile expires in 48 hours; requesting updated WireGuard config.',
        status: 'IN_PROGRESS',
        resolutionNote: 'IT Security has issued a new key pair; verifying handshake.',
        assignedTo: 'IT & Operations Desk',
        createdAt: new Date(Date.now() - 86400000).toISOString(),
      },
      {
        id: 'tkt_2',
        ticketCode: 'HD-1042',
        employeeId: 'emp_1002',
        employeeName: 'Vikram Sethi',
        employeeCode: 'EMP-1002',
        category: 'PAYROLL',
        priority: 'MEDIUM',
        subject: 'Form 12BB Investment Declaration Window',
        description: 'Confirming the cutoff date for submitting updated HRA rent receipts.',
        status: 'RESOLVED',
        resolutionNote: 'Cutoff is 20th of next month; upload receipts via HR Desk.',
        assignedTo: 'Meera Nair',
        createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
      },
    ],
  };
}

let cachedStore: MultiCompanyStore | null = null;

function migrateCompaniesArray(companies: DatabaseState[]): boolean {
  const seed = createInitialState();
  let mutated = false;
  companies.forEach((c) => {
    if (c.settings?.companyName === 'MyHr Workforce Systems') {
      c.settings.companyName = 'MyHR Workforce Systems';
      mutated = true;
    }
    if (!Array.isArray(c.jobs)) {
      c.jobs = c.companyCode === 'MYHR' ? seed.jobs : [];
      mutated = true;
    }
    if (!Array.isArray(c.candidates)) {
      c.candidates = c.companyCode === 'MYHR' ? seed.candidates : [];
      mutated = true;
    }
    if (!Array.isArray(c.expenses)) {
      c.expenses = c.companyCode === 'MYHR' ? seed.expenses : [];
      mutated = true;
    }
    if (!Array.isArray(c.goals)) {
      c.goals = c.companyCode === 'MYHR' ? seed.goals : [];
      mutated = true;
    }
    if (!Array.isArray(c.kudos)) {
      c.kudos = c.companyCode === 'MYHR' ? seed.kudos : [];
      mutated = true;
    }
    if (!Array.isArray(c.polls)) {
      c.polls = c.companyCode === 'MYHR' ? seed.polls : [];
      mutated = true;
    }
    if (!Array.isArray(c.assets)) {
      c.assets = c.companyCode === 'MYHR' ? seed.assets : [];
      mutated = true;
    }
    if (!Array.isArray(c.tickets)) {
      c.tickets = c.companyCode === 'MYHR' ? seed.tickets : [];
      mutated = true;
    }
    if (Array.isArray(c.departments)) {
      c.departments.forEach((dept) => {
        if (!dept.level || !dept.level.trim()) {
          const parts = (dept.floorZone || '')
            .split('·')
            .map((p) => p.trim())
            .filter(Boolean);
          dept.level = parts[0] || 'Level 1';
          if (parts.length > 1 && dept.wing === undefined) {
            dept.wing = parts.slice(1).join(' · ');
          }
          dept.floorZone = dept.wing?.trim()
            ? `${dept.level} · ${dept.wing.trim()}`
            : dept.level;
          mutated = true;
        }
      });
    }
    if (!Array.isArray(c.levelLeavePolicies)) {
      const uniqueLevels = Array.from(
        new Set(
          (c.departments || [])
            .map((d) => d.level?.trim())
            .filter((lvl): lvl is string => Boolean(lvl))
        )
      );
      c.levelLeavePolicies =
        c.companyCode === 'MYHR'
          ? seed.levelLeavePolicies
          : uniqueLevels.map((lvl) => ({
              level: lvl,
              casualTotal: 12,
              sickTotal: 8,
              earnedTotal: 15,
            }));
      mutated = true;
    }
  });
  return mutated;
}

function companySortOrder(company: DatabaseState): number {
  if (company.id === 'comp_myhr' || company.companyCode === 'MYHR') return 0;
  const num = Number(company.id.replace('comp_', ''));
  return Number.isFinite(num) && num > 0 ? num : Date.now();
}

async function getOrCreatePgSecret(pool: pg.Pool, name: string): Promise<string> {
  const generated = crypto.randomBytes(32).toString('hex');
  await pool.query(
    'INSERT INTO myhr_runtime_secrets (name, value) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING',
    [name, generated]
  );
  const res = await pool.query<{ value: string }>(
    'SELECT value FROM myhr_runtime_secrets WHERE name = $1 LIMIT 1',
    [name]
  );
  return res.rows[0]?.value || generated;
}

async function ensurePostgresReady(): Promise<void> {
  if (!DATABASE_URL) return;
  if (!pgInitPromise) {
    pgInitPromise = (async () => {
      const pool = getPgPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS myhr_companies (
          id TEXT PRIMARY KEY,
          company_code TEXT UNIQUE NOT NULL,
          state_json JSONB NOT NULL,
          sort_order BIGINT NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS myhr_runtime_secrets (
          name TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS myhr_admin_resets (
          reset_key TEXT PRIMARY KEY,
          code_hash TEXT NOT NULL,
          expires_at BIGINT NOT NULL,
          attempts INT NOT NULL DEFAULT 0
        );
      `);

      if (!process.env.SESSION_SECRET?.trim()) {
        runtimeSessionSecret = await getOrCreatePgSecret(pool, 'session_secret');
      }
      if (!process.env.PASSWORD_VAULT_KEY?.trim()) {
        runtimeVaultKeyHex = await getOrCreatePgSecret(pool, 'vault_key');
      }

      const countRes = await pool.query<{ cnt: string }>(
        'SELECT COUNT(*)::text AS cnt FROM myhr_companies'
      );
      if (Number(countRes.rows[0]?.cnt || '0') === 0) {
        const initial = createInitialState();
        await pool.query(
          `INSERT INTO myhr_companies (id, company_code, state_json, sort_order)
           VALUES ($1, $2, $3::jsonb, $4)
           ON CONFLICT (id) DO NOTHING`,
          [initial.id, initial.companyCode.toUpperCase(), JSON.stringify(initial), 0]
        );
      }
    })().catch((err) => {
      pgInitPromise = null;
      throw err;
    });
  }
  await pgInitPromise;
}

export async function checkDatabaseHealth(): Promise<{
  ok: boolean;
  storage: 'postgres' | 'ephemeral-tmp' | 'local-file';
  issue?: 'tls' | 'auth' | 'network' | 'timeout' | 'database';
}> {
  if (!DATABASE_URL) {
    return {
      ok: true,
      storage: IS_SERVERLESS ? 'ephemeral-tmp' : 'local-file',
    };
  }
  try {
    await ensurePostgresReady();
    await getPgPool().query('SELECT 1');
    return { ok: true, storage: 'postgres' };
  } catch (err) {
    const pgErr = err as { code?: string; message?: string };
    const code = String(pgErr?.code || '');
    const msg = String(pgErr?.message || '');
    console.error('Database health check failed:', code || msg);
    let issue: 'tls' | 'auth' | 'network' | 'timeout' | 'database' = 'database';
    if (
      code.includes('CERT') ||
      code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
      /certificate|ssl|tls/i.test(msg)
    ) {
      issue = 'tls';
    } else if (code === '28P01' || code === '28000' || /password|auth/i.test(msg)) {
      issue = 'auth';
    } else if (code === 'ETIMEDOUT' || /timeout/i.test(msg)) {
      issue = 'timeout';
    } else if (
      code === 'ENOTFOUND' ||
      code === 'ECONNREFUSED' ||
      code === 'ENETUNREACH' ||
      code === 'EHOSTUNREACH'
    ) {
      issue = 'network';
    }
    return { ok: false, storage: 'postgres', issue };
  }
}

export async function syncStoreFromPostgres(): Promise<void> {
  if (!DATABASE_URL) return;
  await ensurePostgresReady();
  const pool = getPgPool();
  const res = await pool.query<{ state_json: DatabaseState }>(
    'SELECT state_json FROM myhr_companies ORDER BY sort_order ASC, id ASC'
  );
  const companies = res.rows.map((r) => r.state_json);
  if (companies.length === 0) {
    const initial = createInitialState();
    await pool.query(
      `INSERT INTO myhr_companies (id, company_code, state_json, sort_order)
       VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (id) DO NOTHING`,
      [initial.id, initial.companyCode.toUpperCase(), JSON.stringify(initial), 0]
    );
    cachedStore = { companies: [initial] };
    return;
  }
  const mutated = migrateCompaniesArray(companies);
  cachedStore = { companies };
  if (mutated) {
    for (const c of companies) {
      await upsertCompanyToPostgres(c);
    }
  }
}

async function upsertCompanyToPostgres(state: DatabaseState): Promise<void> {
  const pool = getPgPool();
  await pool.query(
    `INSERT INTO myhr_companies (id, company_code, state_json, sort_order, updated_at)
     VALUES ($1, $2, $3::jsonb, $4, NOW())
     ON CONFLICT (id) DO UPDATE SET
       company_code = EXCLUDED.company_code,
       state_json = EXCLUDED.state_json,
       updated_at = NOW()`,
    [
      state.id,
      state.companyCode.toUpperCase(),
      JSON.stringify(state),
      companySortOrder(state),
    ]
  );
}

export function runWithDbContext<T>(fn: () => T): {
  context: DbRequestContext;
  result: T;
} {
  const context: DbRequestContext = {
    dirtyCompanyIds: new Set<string>(),
    flushed: false,
  };
  const result = dbRequestStorage.run(context, fn);
  return { context, result };
}

export function getDbRequestContext(): DbRequestContext | undefined {
  return dbRequestStorage.getStore();
}

export async function flushDirtyCompanies(
  context: DbRequestContext
): Promise<void> {
  if (!DATABASE_URL || context.dirtyCompanyIds.size === 0 || context.flushed) {
    return;
  }
  context.flushed = true;
  const ids = Array.from(context.dirtyCompanyIds);
  context.dirtyCompanyIds.clear();
  const store = cachedStore;
  if (!store) return;
  for (const id of ids) {
    const company = store.companies.find((c) => c.id === id);
    if (company) {
      await upsertCompanyToPostgres(company);
    }
  }
}

function markCompanyDirty(companyId: string): void {
  if (!DATABASE_URL) return;
  const ctx = dbRequestStorage.getStore();
  if (ctx) {
    ctx.dirtyCompanyIds.add(companyId);
    ctx.flushed = false;
  } else {
    const company = cachedStore?.companies.find((c) => c.id === companyId);
    if (company) {
      void upsertCompanyToPostgres(company).catch((err) => {
        console.error('Failed to persist company state:', err);
      });
    }
  }
}

export async function getAdminResetRecord(
  key: string
): Promise<{ codeHash: string; expiresAt: number; attempts: number } | null> {
  if (!DATABASE_URL) {
    return localAdminResetStore.get(key) || null;
  }
  await ensurePostgresReady();
  const res = await getPgPool().query<{
    code_hash: string;
    expires_at: string;
    attempts: number;
  }>(
    'SELECT code_hash, expires_at::text, attempts FROM myhr_admin_resets WHERE reset_key = $1 LIMIT 1',
    [key]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    codeHash: row.code_hash,
    expiresAt: Number(row.expires_at),
    attempts: row.attempts,
  };
}

export async function setAdminResetRecord(
  key: string,
  entry: { codeHash: string; expiresAt: number; attempts: number }
): Promise<void> {
  if (!DATABASE_URL) {
    localAdminResetStore.set(key, entry);
    return;
  }
  await ensurePostgresReady();
  await getPgPool().query(
    `INSERT INTO myhr_admin_resets (reset_key, code_hash, expires_at, attempts)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (reset_key) DO UPDATE SET
       code_hash = EXCLUDED.code_hash,
       expires_at = EXCLUDED.expires_at,
       attempts = EXCLUDED.attempts`,
    [key, entry.codeHash, entry.expiresAt, entry.attempts]
  );
}

export async function deleteAdminResetRecord(key: string): Promise<void> {
  if (!DATABASE_URL) {
    localAdminResetStore.delete(key);
    return;
  }
  await ensurePostgresReady();
  await getPgPool().query('DELETE FROM myhr_admin_resets WHERE reset_key = $1', [
    key,
  ]);
}

function writeLocalStoreFile(store: MultiCompanyStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  } else {
    try {
      fs.chmodSync(DATA_DIR, 0o700);
    } catch {
      // ignore chmod errors on unsupported filesystems
    }
  }
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), {
    encoding: 'utf-8',
    mode: 0o600,
  });
  fs.renameSync(tmpFile, DB_FILE);
  try {
    fs.chmodSync(DB_FILE, 0o600);
  } catch {
    // ignore chmod errors on unsupported filesystems
  }
}

export function getStore(): MultiCompanyStore {
  if (cachedStore) return cachedStore;
  if (DATABASE_URL) {
    cachedStore = { companies: [createInitialState()] };
    return cachedStore;
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  } else {
    try {
      fs.chmodSync(DATA_DIR, 0o700);
    } catch {
      // ignore chmod errors on unsupported filesystems
    }
  }
  if (fs.existsSync(DB_FILE)) {
    try {
      fs.chmodSync(DB_FILE, 0o600);
    } catch {
      // ignore chmod errors on unsupported filesystems
    }
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<MultiCompanyStore> & Partial<DatabaseState>;
      if (Array.isArray(parsed.companies) && parsed.companies.length > 0) {
        const mutated = migrateCompaniesArray(parsed.companies);
        cachedStore = parsed as MultiCompanyStore;
        if (mutated) saveStore(cachedStore);
        return cachedStore;
      }
      if (parsed.settings && Array.isArray(parsed.employees)) {
        const migrated: DatabaseState = {
          ...(parsed as DatabaseState),
          id: 'comp_myhr',
          companyCode: parsed.settings.companyCode || 'MYHR',
          settings: {
            ...parsed.settings,
            companyCode: parsed.settings.companyCode || 'MYHR',
          },
          levelLeavePolicies:
            parsed.levelLeavePolicies || createInitialState().levelLeavePolicies,
          jobs: parsed.jobs || [],
          candidates: parsed.candidates || [],
          expenses: parsed.expenses || [],
          goals: parsed.goals || [],
          kudos: parsed.kudos || [],
          polls: parsed.polls || [],
          assets: parsed.assets || [],
          tickets: parsed.tickets || [],
        };
        cachedStore = { companies: [migrated] };
        saveStore(cachedStore);
        return cachedStore;
      }
    } catch {
      // Fallback to fresh seed if corrupted
    }
  }
  cachedStore = { companies: [createInitialState()] };
  saveStore(cachedStore);
  return cachedStore;
}

export function saveStore(store: MultiCompanyStore): void {
  cachedStore = store;
  if (DATABASE_URL) {
    for (const company of store.companies) {
      markCompanyDirty(company.id);
    }
    return;
  }
  writeLocalStoreFile(store);
}

export function getCompanyByIdOrCode(idOrCode?: string): DatabaseState {
  const store = getStore();
  if (!idOrCode) return store.companies[0];
  const norm = idOrCode.trim().toUpperCase();
  return (
    store.companies.find(
      (c) => c.id === idOrCode || c.companyCode.toUpperCase() === norm
    ) || store.companies[0]
  );
}

export function findCompanyExact(idOrCode: string): DatabaseState | undefined {
  const store = getStore();
  const norm = idOrCode.trim().toUpperCase();
  return store.companies.find(
    (c) => c.id === idOrCode || c.companyCode.toUpperCase() === norm
  );
}

export function createNewCompanyWorkspace(params: {
  companyCode: string;
  companyName: string;
  headquartersName: string;
  address: string;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  latitude?: number;
  longitude?: number;
}): DatabaseState {
  const store = getStore();
  const today = new Date();
  const y = today.getFullYear();
  const code = params.companyCode.trim().toUpperCase();
  const adminId = `emp_admin_${Date.now()}`;

  const workspace: DatabaseState = {
    id: `comp_${Date.now()}`,
    companyCode: code,
    settings: {
      companyCode: code,
      companyName: params.companyName.trim().slice(0, 80),
      logoUrl: '',
      tagline: 'Unified People, Attendance & Payroll Workspace',
      legalName: params.companyName.trim().slice(0, 120),
      companyType: 'Private Limited',
      industry: '',
      foundedYear: String(y),
      website: '',
      supportEmail: params.adminEmail.trim().slice(0, 120),
      contactPhone: '',
      cinNumber: '',
      gstNumber: '',
      companyPanNumber: '',
      tanNumber: '',
      aboutCompany: '',
      headquartersName: params.headquartersName.trim().slice(0, 80),
      address: params.address.trim().slice(0, 200),
      latitude: typeof params.latitude === 'number' ? params.latitude : 12.9716,
      longitude: typeof params.longitude === 'number' ? params.longitude : 77.5946,
      radiusMeters: 25,
      shiftStartTime: '09:30',
      lateCutoffTime: '09:45',
      shiftEndTime: '18:30',
      workingDays: [1, 2, 3, 4, 5],
    },
    employees: [
      {
        id: adminId,
        employeeCode: 'ADMIN-001',
        passwordHash: hashPassword(params.adminPassword.trim()),
        passwordVault: encryptPasswordVault(params.adminPassword.trim()),
        fullName: params.adminName.trim().slice(0, 80),
        email: params.adminEmail.trim().slice(0, 120),
        personalEmail: params.adminEmail.trim().slice(0, 120),
        phone: '+91 98000 00000',
        emergencyContactName: 'HR Emergency Desk',
        emergencyContactPhone: '+91 98000 00001',
        bloodGroup: 'O+',
        address: params.address.trim().slice(0, 200),
        department: 'Executive & Operations',
        designation: 'Workspace Administrator',
        role: 'ADMIN',
        reportingManagerId: null,
        officeBranch: params.headquartersName.trim().slice(0, 80),
        joiningDate: getLocalDateStr(),
        avatarUrl: '/src/assets/images/avatar_admin_1797263256578.jpg',
        workMode: 'ONSITE',
        isWfhExempt: false,
        shiftName: 'General Day Shift',
        shiftStartTime: '09:30',
        shiftEndTime: '18:30',
        status: 'ACTIVE',
        salary: {
          basic: 90000,
          hra: 36000,
          specialAllowance: 25000,
          conveyance: 4000,
          pfDeduction: 10800,
          professionalTax: 200,
          tds: 16000,
          bankName: 'Corporate Payroll Bank',
          accountLast4: '1001',
          panMasked: 'ABCDE****A',
          uanNumber: '100900000001',
          currency: 'INR',
        },
      },
    ],
    attendance: [],
    leaveRequests: [],
    wfhRequests: [],
    departments: [
      {
        id: `dept_exec_${Date.now()}`,
        name: 'Executive & Operations',
        code: 'OPS',
        headEmployeeId: adminId,
        headName: params.adminName.trim().slice(0, 80),
        level: 'Level 3',
        wing: 'Main Wing',
        floorZone: 'Level 3 · Main Wing',
        description: 'Company administration, operations, and workforce governance.',
      },
      {
        id: `dept_eng_${Date.now() + 1}`,
        name: 'Engineering',
        code: 'ENG',
        headEmployeeId: null,
        headName: 'Unassigned',
        level: 'Level 2',
        wing: 'Tech Bay',
        floorZone: 'Level 2 · Tech Bay',
        description: 'Software engineering, product delivery, and technical support.',
      },
      {
        id: `dept_hr_${Date.now() + 2}`,
        name: 'People Operations',
        code: 'HR',
        headEmployeeId: null,
        headName: 'Unassigned',
        level: 'Level 1',
        wing: 'Atrium Suite',
        floorZone: 'Level 1 · Atrium Suite',
        description: 'HR, payroll management, and employee onboarding.',
      },
    ],
    levelLeavePolicies: [
      { level: 'Level 3', casualTotal: 15, sickTotal: 10, earnedTotal: 18 },
      { level: 'Level 2', casualTotal: 12, sickTotal: 8, earnedTotal: 15 },
      { level: 'Level 1', casualTotal: 10, sickTotal: 6, earnedTotal: 12 },
    ],
    branches: [
      {
        id: `br_hq_${Date.now()}`,
        name: params.headquartersName.trim().slice(0, 80),
        city: 'Headquarters',
        address: params.address.trim().slice(0, 200),
        capacity: 100,
        facilities: ['GPS Geofenced Attendance (25m)', 'Meeting Rooms'],
        isHeadquarters: true,
      },
    ],
    holidays: [
      { id: `hol_1_${Date.now()}`, date: `${y}-01-26`, name: 'Republic Day', type: 'NATIONAL' },
      { id: `hol_2_${Date.now()}`, date: `${y}-08-15`, name: 'Independence Day', type: 'NATIONAL' },
      { id: `hol_3_${Date.now()}`, date: `${y}-12-25`, name: 'Christmas Day', type: 'COMPANY' },
      { id: `hol_4_${Date.now()}`, date: `${y + 1}-01-01`, name: 'New Year Day', type: 'COMPANY' },
    ],
    announcements: [
      {
        id: `ann_welcome_${Date.now()}`,
        title: `Welcome to ${params.companyName.trim()} on MyHR`,
        body: 'Your company portal is active. Add employees in Admin Console, configure your 20–150m office premises circle, and begin tracking attendance.',
        category: 'GENERAL',
        authorName: params.adminName.trim().slice(0, 80),
        createdAt: new Date().toISOString(),
      },
    ],
    jobs: [],
    candidates: [],
    expenses: [],
    goals: [],
    kudos: [],
    polls: [
      {
        id: `poll_welcome_${Date.now()}`,
        question: 'Which office wellness initiative should we prioritize this quarter?',
        options: [
          { id: 'opt_1', label: 'Flexible Friday Hours', votes: 0 },
          { id: 'opt_2', label: 'Monthly Team Lunch', votes: 0 },
          { id: 'opt_3', label: 'Learning & Certification Stipend', votes: 0 },
        ],
        votedEmployeeIds: [],
        createdAt: new Date().toISOString(),
      },
    ],
    assets: [],
    tickets: [],
  };

  store.companies.push(workspace);
  cachedStore = store;
  if (DATABASE_URL) {
    markCompanyDirty(workspace.id);
  } else {
    writeLocalStoreFile(store);
  }
  return workspace;
}

export function getDb(): DatabaseState {
  return getStore().companies[0];
}

export function saveDb(state: DatabaseState): void {
  const store = getStore();
  const idx = store.companies.findIndex((c) => c.id === state.id);
  if (idx >= 0) {
    store.companies[idx] = state;
  } else {
    store.companies.push(state);
  }
  cachedStore = store;
  if (DATABASE_URL) {
    markCompanyDirty(state.id);
  } else {
    writeLocalStoreFile(store);
  }
}

export function getTodayPresence(
  db: DatabaseState,
  employee: StoredEmployee,
  todayStr: string
): TodayPresenceStatus {
  const rec = db.attendance.find(
    (a) => a.employeeId === employee.id && a.date === todayStr
  );
  if (rec) {
    if (rec.status === 'LEAVE') return 'ON_LEAVE';
    if (rec.checkOutTime) return 'CHECKED_OUT';
    if (rec.isWfh || rec.status === 'WFH') return 'WFH';
    if (rec.checkInTime) return 'IN_OFFICE';
  }
  const approvedLeaveToday = db.leaveRequests.find(
    (l) =>
      l.employeeId === employee.id &&
      l.status === 'APPROVED' &&
      l.startDate <= todayStr &&
      l.endDate >= todayStr
  );
  if (approvedLeaveToday) return 'ON_LEAVE';
  return 'NOT_IN_YET';
}

export function toPublicEmployee(
  db: DatabaseState,
  emp: StoredEmployee
): PublicEmployee {
  const todayStr = getLocalDateStr();
  const manager = emp.reportingManagerId
    ? db.employees.find((e) => e.id === emp.reportingManagerId)
    : undefined;
  const dept = db.departments.find((d) => d.name === emp.department);
  return {
    id: emp.id,
    employeeCode: emp.employeeCode,
    fullName: emp.fullName,
    email: emp.email,
    phone: emp.phone,
    department: emp.department,
    level: emp.level?.trim() || dept?.level || undefined,
    designation: emp.designation,
    role: emp.role,
    reportingManagerId: emp.reportingManagerId,
    reportingManagerName: manager ? manager.fullName : 'Board / Executive',
    officeBranch: emp.officeBranch,
    joiningDate: emp.joiningDate,
    avatarUrl: emp.avatarUrl,
    ...(emp.gender ? { gender: emp.gender } : {}),
    workMode: emp.workMode,
    isWfhExempt: emp.isWfhExempt,
    shiftName: emp.shiftName,
    shiftStartTime: emp.shiftStartTime,
    shiftEndTime: emp.shiftEndTime,
    status: emp.status,
    todayStatus: getTodayPresence(db, emp, todayStr),
    loginEnabled: Boolean(emp.passwordHash) || (emp.employeeCode === 'ADMIN-001' && Boolean(process.env.ADMIN_PASSCODE?.trim())),
  };
}

export function toPrivateEmployee(
  db: DatabaseState,
  emp: StoredEmployee,
  includeSalary: boolean
): PrivateEmployee {
  const pub = toPublicEmployee(db, emp);
  return {
    ...pub,
    personalEmail: emp.personalEmail,
    emergencyContactName: emp.emergencyContactName,
    emergencyContactPhone: emp.emergencyContactPhone,
    bloodGroup: emp.bloodGroup,
    ...(emp.nationality ? { nationality: emp.nationality } : {}),
    address: emp.address,
    ...(includeSalary && emp.panNumber ? { panNumber: emp.panNumber } : {}),
    ...(includeSalary && emp.aadhaarNumber ? { aadhaarNumber: emp.aadhaarNumber } : {}),
    ...(includeSalary ? { salary: emp.salary } : {}),
    ...(includeSalary ? { leaveOverride: emp.leaveOverride ?? null } : {}),
    ...(includeSalary ? { editedSharedFields: emp.editedSharedFields ?? [] } : {}),
  };
}

export function isWfhAllowedForDate(
  db: DatabaseState,
  emp: StoredEmployee,
  dateStr: string
): boolean {
  if (emp.isWfhExempt || emp.workMode === 'WFH') return true;
  return db.wfhRequests.some(
    (w) =>
      w.employeeId === emp.id &&
      w.status === 'APPROVED' &&
      w.startDate <= dateStr &&
      w.endDate >= dateStr
  );
}
