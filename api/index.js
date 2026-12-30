// server/app.ts
import "dotenv/config";
import crypto3 from "node:crypto";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";

// server/db.ts
import { AsyncLocalStorage } from "node:async_hooks";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
var IS_SERVERLESS = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
);
var DATABASE_URL = process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim() || process.env.POSTGRES_PRISMA_URL?.trim() || "";
var DATA_DIR = IS_SERVERLESS ? "/tmp/myhr-data" : path.resolve(process.cwd(), "data");
var DB_FILE = path.join(DATA_DIR, "myhr-db.json");
var VAULT_KEY_FILE = path.join(DATA_DIR, ".vault-key");
var SESSION_SECRET_FILE = path.join(DATA_DIR, ".session-secret");
function isPostgresConfigured() {
  return Boolean(DATABASE_URL);
}
var dbRequestStorage = new AsyncLocalStorage();
var localAdminResetStore = /* @__PURE__ */ new Map();
var pgPool = null;
var pgInitPromise = null;
var runtimeSessionSecret = null;
var runtimeVaultKeyHex = null;
function isSupabaseHost(hostname) {
  const h = hostname.toLowerCase();
  return h.endsWith(".supabase.co") || h.endsWith(".supabase.com") || h.endsWith(".pooler.supabase.com");
}
function getPgPool() {
  if (pgPool) return pgPool;
  let connectionString = DATABASE_URL;
  const customCa = process.env.DATABASE_CA_CERT?.trim().replace(/\\n/g, "\n");
  let useSsl = customCa ? { rejectUnauthorized: true, ca: customCa } : { rejectUnauthorized: true };
  try {
    const parsed = new URL(DATABASE_URL);
    const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
    const isLocalHost = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    const isSupabase = isSupabaseHost(parsed.hostname);
    if (sslMode === "disable" || isLocalHost) {
      useSsl = false;
    } else if (!customCa && isSupabase && sslMode !== "verify-full" && sslMode !== "verify-ca") {
      parsed.searchParams.delete("sslmode");
      parsed.searchParams.delete("supa");
      connectionString = parsed.toString();
      useSsl = { rejectUnauthorized: false };
    } else if (customCa) {
      parsed.searchParams.delete("sslmode");
      connectionString = parsed.toString();
      useSsl = { rejectUnauthorized: true, ca: customCa };
    }
  } catch {
  }
  pgPool = new pg.Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 3e4,
    connectionTimeoutMillis: 1e4,
    ssl: useSsl
  });
  return pgPool;
}
function getSessionSecret() {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) {
    return envSecret;
  }
  if (runtimeSessionSecret) {
    return runtimeSessionSecret;
  }
  if (DATABASE_URL) {
    runtimeSessionSecret = crypto.randomBytes(32).toString("hex");
    return runtimeSessionSecret;
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 448 });
  }
  if (fs.existsSync(SESSION_SECRET_FILE)) {
    try {
      fs.chmodSync(SESSION_SECRET_FILE, 384);
    } catch {
    }
    const raw = fs.readFileSync(SESSION_SECRET_FILE, "utf-8").trim();
    if (/^[0-9a-f]{64}$/i.test(raw)) {
      runtimeSessionSecret = raw;
      return raw;
    }
  }
  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(SESSION_SECRET_FILE, generated, { mode: 384 });
  runtimeSessionSecret = generated;
  return generated;
}
function getVaultKey() {
  const envKey = process.env.PASSWORD_VAULT_KEY?.trim();
  if (envKey) {
    return crypto.createHash("sha256").update(envKey).digest();
  }
  if (runtimeVaultKeyHex) {
    return Buffer.from(runtimeVaultKeyHex, "hex");
  }
  if (DATABASE_URL) {
    runtimeVaultKeyHex = crypto.randomBytes(32).toString("hex");
    return Buffer.from(runtimeVaultKeyHex, "hex");
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 448 });
  }
  if (fs.existsSync(VAULT_KEY_FILE)) {
    try {
      fs.chmodSync(VAULT_KEY_FILE, 384);
    } catch {
    }
    const raw = fs.readFileSync(VAULT_KEY_FILE, "utf-8").trim();
    if (/^[0-9a-f]{64}$/i.test(raw)) {
      runtimeVaultKeyHex = raw;
      return Buffer.from(raw, "hex");
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(VAULT_KEY_FILE, generated.toString("hex"), { mode: 384 });
  runtimeVaultKeyHex = generated.toString("hex");
  return generated;
}
function encryptPasswordVault(password) {
  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(password, "utf-8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}
function decryptPasswordVault(vault) {
  if (!vault) return null;
  const parts = vault.split(":");
  if (parts.length !== 3) return null;
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const key = getVaultKey();
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final()
    ]);
    return decrypted.toString("utf-8");
  } catch {
    return null;
  }
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const keyBuffer = Buffer.from(keyHex, "hex");
  const derivedBuffer = crypto.scryptSync(password, salt, 64, {
    N: 16384,
    r: 8,
    p: 1
  });
  if (keyBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
}
function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const toRad = (deg) => deg * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}
function getLocalDateStr(date = /* @__PURE__ */ new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function getTimeStr(date = /* @__PURE__ */ new Date()) {
  const h = String(date.getHours()).padStart(2, "0");
  const m = String(date.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}
function parseTimeMinutes(hhmm) {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}
function buildSeedAttendance(employees) {
  const now = /* @__PURE__ */ new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const todayDay = now.getDate();
  const records = [];
  for (let day = 1; day < todayDay; day++) {
    const dt = new Date(year, month, day);
    const dow = dt.getDay();
    if (dow === 0 || dow === 6) continue;
    const dateStr = getLocalDateStr(dt);
    employees.forEach((emp, idx) => {
      if (emp.status !== "ACTIVE") return;
      const seedKey = (day * 7 + idx * 3) % 15;
      if (emp.isWfhExempt) {
        records.push({
          id: `att_${emp.id}_${dateStr}`,
          employeeId: emp.id,
          date: dateStr,
          checkInTime: "09:24",
          checkOutTime: "18:35",
          status: "WFH",
          checkInLat: null,
          checkInLng: null,
          distanceMeters: null,
          isWfh: true,
          lateMinutes: 0,
          workHours: 9.1,
          notes: "Approved remote engineering shift"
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
          status: "ABSENT",
          checkInLat: null,
          checkInLng: null,
          distanceMeters: null,
          isWfh: false,
          lateMinutes: 0,
          workHours: 0,
          notes: "Unplanned absence / no punch recorded"
        });
      } else if (seedKey === 5 || seedKey === 11) {
        const lateMins = 18 + idx * 7;
        const totalMins = 9 * 60 + 45 + lateMins;
        const hh = String(Math.floor(totalMins / 60)).padStart(2, "0");
        const mm = String(totalMins % 60).padStart(2, "0");
        records.push({
          id: `att_${emp.id}_${dateStr}`,
          employeeId: emp.id,
          date: dateStr,
          checkInTime: `${hh}:${mm}`,
          checkOutTime: "18:50",
          status: "LATE",
          checkInLat: 12.9716,
          checkInLng: 77.5946,
          distanceMeters: 11,
          isWfh: false,
          lateMinutes: lateMins,
          workHours: Number((8.8 - lateMins / 60).toFixed(1)),
          notes: `Checked in ${lateMins}m after 09:45 cutoff`
        });
      } else if (seedKey === 9 && emp.role !== "ADMIN") {
        records.push({
          id: `att_${emp.id}_${dateStr}`,
          employeeId: emp.id,
          date: dateStr,
          checkInTime: null,
          checkOutTime: null,
          status: "LEAVE",
          checkInLat: null,
          checkInLng: null,
          distanceMeters: null,
          isWfh: false,
          lateMinutes: 0,
          workHours: 0,
          notes: "Approved casual leave"
        });
      } else {
        const minOffset = 15 + (day + idx * 4) % 24;
        records.push({
          id: `att_${emp.id}_${dateStr}`,
          employeeId: emp.id,
          date: dateStr,
          checkInTime: `09:${String(minOffset).padStart(2, "0")}`,
          checkOutTime: "18:36",
          status: "PRESENT",
          checkInLat: 12.9716,
          checkInLng: 77.5946,
          distanceMeters: 8 + (day + idx) % 14,
          isWfh: false,
          lateMinutes: 0,
          workHours: 9,
          notes: "In-office verified punch"
        });
      }
    });
  }
  return records;
}
function createInitialState() {
  const employees = [
    {
      id: "emp_admin_001",
      employeeCode: "ADMIN-001",
      passwordHash: "",
      fullName: "Arjun Mehta",
      email: "arjun.mehta@myhr.company",
      personalEmail: "arjun.personal@example.com",
      phone: "+91 98450 11220",
      emergencyContactName: "Priya Mehta",
      emergencyContactPhone: "+91 98450 11221",
      bloodGroup: "O+",
      address: "42 Indiranagar 100ft Rd, Bengaluru 560038",
      department: "Executive & Operations",
      designation: "Director of Operations",
      role: "ADMIN",
      reportingManagerId: null,
      officeBranch: "Bengaluru HQ \u2014 Nexus Tower",
      joiningDate: "2022-03-14",
      avatarUrl: "/src/assets/images/avatar_admin_1797263256578.jpg",
      workMode: "ONSITE",
      isWfhExempt: false,
      shiftName: "General Day Shift",
      shiftStartTime: "09:30",
      shiftEndTime: "18:30",
      status: "ACTIVE",
      salary: {
        basic: 115e3,
        hra: 46e3,
        specialAllowance: 38e3,
        conveyance: 5e3,
        pfDeduction: 13800,
        professionalTax: 200,
        tds: 24500,
        bankName: "HDFC Corporate Bank",
        accountLast4: "8841",
        panMasked: "ABCPM****K",
        uanNumber: "100948271102",
        currency: "INR"
      }
    },
    {
      id: "emp_1001",
      employeeCode: "EMP-1001",
      passwordHash: "",
      fullName: "Ananya Iyer",
      email: "ananya.iyer@myhr.company",
      personalEmail: "ananya.iyer@example.com",
      phone: "+91 99001 44510",
      emergencyContactName: "Karthik Iyer",
      emergencyContactPhone: "+91 99001 44511",
      bloodGroup: "A+",
      address: "18 Koramangala 4th Block, Bengaluru 560034",
      department: "Engineering",
      designation: "Staff Engineering Lead",
      role: "EMPLOYEE",
      reportingManagerId: "emp_admin_001",
      officeBranch: "Bengaluru HQ \u2014 Nexus Tower",
      joiningDate: "2023-01-09",
      avatarUrl: "/src/assets/images/avatar_emp_1_1797263256763.jpg",
      workMode: "HYBRID",
      isWfhExempt: false,
      shiftName: "General Day Shift",
      shiftStartTime: "09:30",
      shiftEndTime: "18:30",
      status: "ACTIVE",
      salary: {
        basic: 88e3,
        hra: 35200,
        specialAllowance: 29e3,
        conveyance: 3200,
        pfDeduction: 10560,
        professionalTax: 200,
        tds: 16200,
        bankName: "ICICI Bank",
        accountLast4: "3094",
        panMasked: "AFZPI****M",
        uanNumber: "100948271148",
        currency: "INR"
      }
    },
    {
      id: "emp_1002",
      employeeCode: "EMP-1002",
      passwordHash: "",
      fullName: "Vikram Sethi",
      email: "vikram.sethi@myhr.company",
      personalEmail: "vikram.sethi@example.com",
      phone: "+91 98860 77812",
      emergencyContactName: "Neha Sethi",
      emergencyContactPhone: "+91 98860 77813",
      bloodGroup: "B+",
      address: "714 HSR Layout Sector 2, Bengaluru 560102",
      department: "Product & Design",
      designation: "Principal Product Designer",
      role: "EMPLOYEE",
      reportingManagerId: "emp_admin_001",
      officeBranch: "Bengaluru HQ \u2014 Nexus Tower",
      joiningDate: "2023-06-05",
      avatarUrl: "/src/assets/images/avatar_emp_2_1797263258087.jpg",
      workMode: "ONSITE",
      isWfhExempt: false,
      shiftName: "General Day Shift",
      shiftStartTime: "09:30",
      shiftEndTime: "18:30",
      status: "ACTIVE",
      salary: {
        basic: 74e3,
        hra: 29600,
        specialAllowance: 22400,
        conveyance: 3e3,
        pfDeduction: 8880,
        professionalTax: 200,
        tds: 11400,
        bankName: "Axis Bank",
        accountLast4: "5129",
        panMasked: "BGHPS****R",
        uanNumber: "100948271204",
        currency: "INR"
      }
    },
    {
      id: "emp_1003",
      employeeCode: "EMP-1003",
      passwordHash: "",
      fullName: "Meera Nair",
      email: "meera.nair@myhr.company",
      personalEmail: "meera.nair@example.com",
      phone: "+91 97410 33091",
      emergencyContactName: "Suresh Nair",
      emergencyContactPhone: "+91 97410 33092",
      bloodGroup: "AB+",
      address: "92 Jayanagar 3rd Block, Bengaluru 560011",
      department: "People Operations",
      designation: "People Operations & HR Manager",
      role: "HR",
      reportingManagerId: "emp_admin_001",
      officeBranch: "Bengaluru HQ \u2014 Nexus Tower",
      joiningDate: "2022-11-21",
      avatarUrl: "/src/assets/images/avatar_emp_3_1797263257470.jpg",
      workMode: "ONSITE",
      isWfhExempt: false,
      shiftName: "General Day Shift",
      shiftStartTime: "09:30",
      shiftEndTime: "18:30",
      status: "ACTIVE",
      salary: {
        basic: 68e3,
        hra: 27200,
        specialAllowance: 19500,
        conveyance: 3e3,
        pfDeduction: 8160,
        professionalTax: 200,
        tds: 9600,
        bankName: "HDFC Corporate Bank",
        accountLast4: "7710",
        panMasked: "CDKPN****T",
        uanNumber: "100948271269",
        currency: "INR"
      }
    },
    {
      id: "emp_1004",
      employeeCode: "EMP-1004",
      passwordHash: "",
      fullName: "Rohan Kulkarni",
      email: "rohan.kulkarni@myhr.company",
      personalEmail: "rohan.k@example.com",
      phone: "+91 98201 66401",
      emergencyContactName: "Sneha Kulkarni",
      emergencyContactPhone: "+91 98201 66402",
      bloodGroup: "O-",
      address: "15 Baner High Street, Pune 411045",
      department: "Engineering",
      designation: "Cloud Infrastructure Engineer",
      role: "EMPLOYEE",
      reportingManagerId: "emp_1001",
      officeBranch: "Remote \u2014 Pune Hub",
      joiningDate: "2024-02-12",
      avatarUrl: "/src/assets/images/avatar_emp_4_1797263257423.jpg",
      workMode: "WFH",
      isWfhExempt: true,
      shiftName: "General Day Shift",
      shiftStartTime: "09:30",
      shiftEndTime: "18:30",
      status: "ACTIVE",
      salary: {
        basic: 64e3,
        hra: 25600,
        specialAllowance: 18400,
        conveyance: 2400,
        pfDeduction: 7680,
        professionalTax: 200,
        tds: 8200,
        bankName: "Kotak Mahindra Bank",
        accountLast4: "9432",
        panMasked: "DJKPK****L",
        uanNumber: "100948271311",
        currency: "INR"
      }
    }
  ];
  const today = /* @__PURE__ */ new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, "0");
  const nextDay = String(Math.min(28, today.getDate() + 2)).padStart(2, "0");
  const nextDayEnd = String(Math.min(28, today.getDate() + 3)).padStart(2, "0");
  return {
    id: "comp_myhr",
    companyCode: "MYHR",
    settings: {
      companyCode: "MYHR",
      companyName: "MyHR Workforce Systems",
      logoUrl: "",
      tagline: "Unified People, Attendance & Payroll Workspace",
      legalName: "MyHR Workforce Systems Pvt. Ltd.",
      companyType: "Private Limited",
      industry: "Enterprise HR & Payroll Software",
      foundedYear: "2021",
      website: "https://myhr.example.com",
      supportEmail: "hr@myhr.example.com",
      contactPhone: "+91 80 4123 9000",
      cinNumber: "U72900KA2021PTC145820",
      gstNumber: "29AABCM1234F1Z5",
      companyPanNumber: "AABCM1234F",
      tanNumber: "BLRM12345E",
      aboutCompany: "MyHR builds unified workforce, attendance, geofenced time-office, and statutory payroll systems for modern distributed teams.",
      headquartersName: "Bengaluru HQ \u2014 Nexus Tower",
      address: "Level 4, Nexus Tech Park, MG Road, Bengaluru 560001",
      latitude: 12.9716,
      longitude: 77.5946,
      radiusMeters: 25,
      shiftStartTime: "09:30",
      lateCutoffTime: "09:45",
      shiftEndTime: "18:30",
      workingDays: [1, 2, 3, 4, 5]
    },
    employees,
    attendance: buildSeedAttendance(employees),
    leaveRequests: [
      {
        id: "lv_101",
        employeeId: "emp_1002",
        employeeName: "Vikram Sethi",
        employeeCode: "EMP-1002",
        department: "Product & Design",
        leaveType: "CASUAL",
        startDate: `${y}-${m}-${nextDay}`,
        endDate: `${y}-${m}-${nextDayEnd}`,
        days: 2,
        isHalfDay: false,
        reason: "Family travel out of city; design handoff completed ahead of sprint.",
        status: "PENDING",
        reviewedBy: null,
        reviewNote: "",
        createdAt: new Date(Date.now() - 864e5).toISOString()
      },
      {
        id: "lv_102",
        employeeId: "emp_1001",
        employeeName: "Ananya Iyer",
        employeeCode: "EMP-1001",
        department: "Engineering",
        leaveType: "SICK",
        startDate: `${y}-${m}-04`,
        endDate: `${y}-${m}-04`,
        days: 1,
        isHalfDay: false,
        reason: "Dental procedure & rest advised.",
        status: "APPROVED",
        reviewedBy: "Arjun Mehta",
        reviewNote: "Approved. Take care.",
        createdAt: new Date(Date.now() - 6 * 864e5).toISOString()
      }
    ],
    wfhRequests: [
      {
        id: "wfh_201",
        employeeId: "emp_1001",
        employeeName: "Ananya Iyer",
        employeeCode: "EMP-1001",
        department: "Engineering",
        startDate: `${y}-${m}-${nextDay}`,
        endDate: `${y}-${m}-${nextDay}`,
        reason: "Deep architecture review & broadband technician visit at home.",
        status: "PENDING",
        reviewedBy: null,
        reviewNote: "",
        createdAt: new Date(Date.now() - 432e5).toISOString()
      }
    ],
    departments: [
      {
        id: "dept_exec",
        name: "Executive & Operations",
        code: "OPS",
        headEmployeeId: "emp_admin_001",
        headName: "Arjun Mehta",
        level: "Level 5",
        wing: "North Wing",
        floorZone: "Level 5 \xB7 North Wing",
        description: "Company governance, facility operations, security, and IT infrastructure."
      },
      {
        id: "dept_eng",
        name: "Engineering",
        code: "ENG",
        headEmployeeId: "emp_1001",
        headName: "Ananya Iyer",
        level: "Level 4",
        wing: "East Bay",
        floorZone: "Level 4 \xB7 East Bay",
        description: "Core platform architecture, backend APIs, cloud reliability, and QA."
      },
      {
        id: "dept_des",
        name: "Product & Design",
        code: "DSN",
        headEmployeeId: "emp_1002",
        headName: "Vikram Sethi",
        level: "Level 4",
        wing: "Studio West",
        floorZone: "Level 4 \xB7 Studio West",
        description: "Product strategy, UX systems, visual design, and customer research."
      },
      {
        id: "dept_hr",
        name: "People Operations",
        code: "HR",
        headEmployeeId: "emp_1003",
        headName: "Meera Nair",
        level: "Level 3",
        wing: "Atrium Suite",
        floorZone: "Level 3 \xB7 Atrium Suite",
        description: "Talent onboarding, payroll compliance, attendance policies, and culture."
      }
    ],
    levelLeavePolicies: [
      { level: "Level 5", casualTotal: 15, sickTotal: 10, earnedTotal: 20 },
      { level: "Level 4", casualTotal: 12, sickTotal: 8, earnedTotal: 18 },
      { level: "Level 3", casualTotal: 12, sickTotal: 8, earnedTotal: 15 }
    ],
    branches: [
      {
        id: "br_blr",
        name: "Bengaluru HQ \u2014 Nexus Tower",
        city: "Bengaluru",
        address: "Level 4, Nexus Tech Park, MG Road, Bengaluru 560001",
        capacity: 120,
        facilities: ["Biometric & GPS Zone (25m)", "Conference Suites", "Cafeteria", "Quiet Pods"],
        isHeadquarters: true
      },
      {
        id: "br_pune",
        name: "Remote \u2014 Pune Hub",
        city: "Pune",
        address: "Co-working Flex Desk, Baner High Street, Pune 411045",
        capacity: 24,
        facilities: ["WFH Approved Zone", "Monthly Meetup Lounge", "High-Speed Fiber"],
        isHeadquarters: false
      }
    ],
    holidays: [
      { id: "hol_1", date: `${y}-01-26`, name: "Republic Day", type: "NATIONAL" },
      { id: "hol_2", date: `${y}-05-01`, name: "Labour Day", type: "NATIONAL" },
      { id: "hol_3", date: `${y}-08-15`, name: "Independence Day", type: "NATIONAL" },
      { id: "hol_4", date: `${y}-10-02`, name: "Gandhi Jayanti", type: "NATIONAL" },
      { id: "hol_5", date: `${y}-12-25`, name: "Christmas Day", type: "COMPANY" },
      { id: "hol_6", date: `${y + 1}-01-01`, name: "New Year Day", type: "COMPANY" }
    ],
    announcements: [
      {
        id: "ann_1",
        title: "Geofenced Attendance Policy (25m Premises Circle)",
        body: "In-office employees must clock in and out within the 25-meter campus perimeter. Approved WFH staff and remote engineers have the geofence requirement automatically waived.",
        category: "POLICY",
        authorName: "Meera Nair",
        createdAt: new Date(Date.now() - 3 * 864e5).toISOString()
      },
      {
        id: "ann_2",
        title: "Monthly Payroll & Salary Slip Cycle",
        body: "December payroll registers close on the 28th. Verified salary slips are available in PDF format under My Finances.",
        category: "PAYROLL",
        authorName: "Arjun Mehta",
        createdAt: new Date(Date.now() - 864e5).toISOString()
      }
    ],
    jobs: [
      {
        id: "job_1",
        title: "Senior Full-Stack Engineer",
        department: "Engineering",
        location: "Bengaluru HQ \u2014 Nexus Tower",
        employmentType: "FULL_TIME",
        openings: 2,
        status: "OPEN",
        createdAt: new Date(Date.now() - 10 * 864e5).toISOString()
      },
      {
        id: "job_2",
        title: "Product Designer \u2014 Design Systems",
        department: "Product & Design",
        location: "Bengaluru HQ (Hybrid)",
        employmentType: "FULL_TIME",
        openings: 1,
        status: "OPEN",
        createdAt: new Date(Date.now() - 6 * 864e5).toISOString()
      },
      {
        id: "job_3",
        title: "Talent Acquisition Specialist",
        department: "People Operations",
        location: "Remote \u2014 Pune Hub",
        employmentType: "CONTRACT",
        openings: 1,
        status: "OPEN",
        createdAt: new Date(Date.now() - 4 * 864e5).toISOString()
      }
    ],
    candidates: [
      {
        id: "cand_1",
        jobId: "job_1",
        jobTitle: "Senior Full-Stack Engineer",
        fullName: "Siddharth Rao",
        email: "siddharth.rao@example.com",
        experienceYears: 6,
        stage: "INTERVIEW",
        notes: "Strong TypeScript & distributed systems background; system design round scheduled.",
        appliedAt: new Date(Date.now() - 5 * 864e5).toISOString()
      },
      {
        id: "cand_2",
        jobId: "job_2",
        jobTitle: "Product Designer \u2014 Design Systems",
        fullName: "Kavya Deshmukh",
        email: "kavya.d@example.com",
        experienceYears: 4,
        stage: "OFFER",
        notes: "Portfolio walkthrough approved by Vikram; offer letter sent.",
        appliedAt: new Date(Date.now() - 7 * 864e5).toISOString()
      },
      {
        id: "cand_3",
        jobId: "job_1",
        jobTitle: "Senior Full-Stack Engineer",
        fullName: "Nikhil Verma",
        email: "nikhil.v@example.com",
        experienceYears: 5,
        stage: "SCREENING",
        notes: "HR initial call completed; awaiting coding assessment.",
        appliedAt: new Date(Date.now() - 2 * 864e5).toISOString()
      }
    ],
    expenses: [
      {
        id: "exp_1",
        employeeId: "emp_1001",
        employeeName: "Ananya Iyer",
        employeeCode: "EMP-1001",
        department: "Engineering",
        category: "SOFTWARE",
        title: "Cloud Monitoring Annual Add-on",
        amount: 6800,
        currency: "INR",
        expenseDate: `${y}-${m}-05`,
        notes: "Production APM license renewal for Q4 release.",
        status: "APPROVED",
        reviewedBy: "Arjun Mehta",
        createdAt: new Date(Date.now() - 4 * 864e5).toISOString()
      },
      {
        id: "exp_2",
        employeeId: "emp_1002",
        employeeName: "Vikram Sethi",
        employeeCode: "EMP-1002",
        department: "Product & Design",
        category: "TRAVEL",
        title: "Client Workshop Cab & Airport Transfer",
        amount: 2450,
        currency: "INR",
        expenseDate: `${y}-${m}-09`,
        notes: "Round-trip airport transit for enterprise UX research session.",
        status: "PENDING",
        reviewedBy: null,
        createdAt: new Date(Date.now() - 2 * 864e5).toISOString()
      },
      {
        id: "exp_3",
        employeeId: "emp_1004",
        employeeName: "Rohan Kulkarni",
        employeeCode: "EMP-1004",
        department: "Engineering",
        category: "EQUIPMENT",
        title: "Ergonomic Laptop Stand & USB-C Hub",
        amount: 4200,
        currency: "INR",
        expenseDate: `${y}-${m}-10`,
        notes: "Remote workstation ergonomics reimbursement.",
        status: "PENDING",
        reviewedBy: null,
        createdAt: new Date(Date.now() - 864e5).toISOString()
      }
    ],
    goals: [
      {
        id: "goal_1",
        employeeId: "emp_1001",
        employeeName: "Ananya Iyer",
        employeeCode: "EMP-1001",
        department: "Engineering",
        title: "Reduce API p95 latency under 120ms across core endpoints",
        cycle: `Q4 ${y}`,
        progress: 80,
        status: "ON_TRACK",
        rating: 5,
        managerFeedback: "Consistent weekly benchmark improvements and solid observability rollout.",
        updatedAt: new Date(Date.now() - 2 * 864e5).toISOString()
      },
      {
        id: "goal_2",
        employeeId: "emp_1002",
        employeeName: "Vikram Sethi",
        employeeCode: "EMP-1002",
        department: "Product & Design",
        title: "Ship unified MyHR Design Tokens & Accessibility Audit",
        cycle: `Q4 ${y}`,
        progress: 100,
        status: "COMPLETED",
        rating: 5,
        managerFeedback: "Delivered ahead of schedule with WCAG AA compliance across modules.",
        updatedAt: new Date(Date.now() - 5 * 864e5).toISOString()
      },
      {
        id: "goal_3",
        employeeId: "emp_1004",
        employeeName: "Rohan Kulkarni",
        employeeCode: "EMP-1004",
        department: "Engineering",
        title: "Automate Zero-Downtime Multi-Region Backup Pipelines",
        cycle: `Q4 ${y}`,
        progress: 55,
        status: "ON_TRACK",
        rating: null,
        managerFeedback: "",
        updatedAt: new Date(Date.now() - 864e5).toISOString()
      }
    ],
    kudos: [
      {
        id: "kudo_1",
        fromEmployeeId: "emp_admin_001",
        fromName: "Arjun Mehta",
        toEmployeeId: "emp_1001",
        toName: "Ananya Iyer",
        badge: "Execution Excellence",
        message: "Thank you for leading the weekend infrastructure migration with zero customer downtime.",
        createdAt: new Date(Date.now() - 2 * 864e5).toISOString()
      },
      {
        id: "kudo_2",
        fromEmployeeId: "emp_1003",
        fromName: "Meera Nair",
        toEmployeeId: "emp_1002",
        toName: "Vikram Sethi",
        badge: "Team Collaborator",
        message: "Huge appreciation for turning around the onboarding handbook visuals in record time.",
        createdAt: new Date(Date.now() - 4 * 864e5).toISOString()
      }
    ],
    polls: [
      {
        id: "poll_1",
        question: "Preferred cadence for Q1 Engineering & Design Townhall?",
        options: [
          { id: "opt_1", label: "Bi-weekly Friday 4 PM", votes: 3 },
          { id: "opt_2", label: "Monthly First Thursday", votes: 2 },
          { id: "opt_3", label: "Async Video + Live Q&A", votes: 1 }
        ],
        votedEmployeeIds: ["emp_admin_001", "emp_1003"],
        createdAt: new Date(Date.now() - 3 * 864e5).toISOString()
      }
    ],
    assets: [
      {
        id: "ast_1",
        assetTag: "MYHR-LPT-014",
        name: 'MacBook Pro 14" M3 Pro (32GB)',
        category: "LAPTOP",
        serialNumber: "C02YM4A9LVDL",
        assignedToId: "emp_1001",
        assignedToName: "Ananya Iyer",
        status: "ASSIGNED",
        assignedDate: "2023-01-10"
      },
      {
        id: "ast_2",
        assetTag: "MYHR-MON-022",
        name: 'Dell UltraSharp 27" 4K USB-C Hub',
        category: "MONITOR",
        serialNumber: "DL-27U-88421",
        assignedToId: "emp_1002",
        assignedToName: "Vikram Sethi",
        status: "ASSIGNED",
        assignedDate: "2023-06-06"
      },
      {
        id: "ast_3",
        assetTag: "MYHR-LPT-031",
        name: "ThinkPad X1 Carbon Gen 11",
        category: "LAPTOP",
        serialNumber: "PF-4920X1-99",
        assignedToId: null,
        assignedToName: null,
        status: "AVAILABLE",
        assignedDate: null
      },
      {
        id: "ast_4",
        assetTag: "MYHR-ACC-009",
        name: "Nexus Tower NFC Smart Access Card",
        category: "ACCESS_CARD",
        serialNumber: "NFC-40912",
        assignedToId: "emp_1003",
        assignedToName: "Meera Nair",
        status: "ASSIGNED",
        assignedDate: "2022-11-22"
      }
    ],
    tickets: [
      {
        id: "tkt_1",
        ticketCode: "HD-1041",
        employeeId: "emp_1004",
        employeeName: "Rohan Kulkarni",
        employeeCode: "EMP-1004",
        category: "IT_SUPPORT",
        priority: "HIGH",
        subject: "Staging VPN Certificate Renewal",
        description: "My corporate VPN profile expires in 48 hours; requesting updated WireGuard config.",
        status: "IN_PROGRESS",
        resolutionNote: "IT Security has issued a new key pair; verifying handshake.",
        assignedTo: "IT & Operations Desk",
        createdAt: new Date(Date.now() - 864e5).toISOString()
      },
      {
        id: "tkt_2",
        ticketCode: "HD-1042",
        employeeId: "emp_1002",
        employeeName: "Vikram Sethi",
        employeeCode: "EMP-1002",
        category: "PAYROLL",
        priority: "MEDIUM",
        subject: "Form 12BB Investment Declaration Window",
        description: "Confirming the cutoff date for submitting updated HRA rent receipts.",
        status: "RESOLVED",
        resolutionNote: "Cutoff is 20th of next month; upload receipts via HR Desk.",
        assignedTo: "Meera Nair",
        createdAt: new Date(Date.now() - 3 * 864e5).toISOString()
      }
    ]
  };
}
var cachedStore = null;
function migrateCompaniesArray(companies) {
  const seed = createInitialState();
  let mutated = false;
  companies.forEach((c) => {
    if (c.settings?.companyName === "MyHr Workforce Systems") {
      c.settings.companyName = "MyHR Workforce Systems";
      mutated = true;
    }
    if (!Array.isArray(c.jobs)) {
      c.jobs = c.companyCode === "MYHR" ? seed.jobs : [];
      mutated = true;
    }
    if (!Array.isArray(c.candidates)) {
      c.candidates = c.companyCode === "MYHR" ? seed.candidates : [];
      mutated = true;
    }
    if (!Array.isArray(c.expenses)) {
      c.expenses = c.companyCode === "MYHR" ? seed.expenses : [];
      mutated = true;
    }
    if (!Array.isArray(c.goals)) {
      c.goals = c.companyCode === "MYHR" ? seed.goals : [];
      mutated = true;
    }
    if (!Array.isArray(c.kudos)) {
      c.kudos = c.companyCode === "MYHR" ? seed.kudos : [];
      mutated = true;
    }
    if (!Array.isArray(c.polls)) {
      c.polls = c.companyCode === "MYHR" ? seed.polls : [];
      mutated = true;
    }
    if (!Array.isArray(c.assets)) {
      c.assets = c.companyCode === "MYHR" ? seed.assets : [];
      mutated = true;
    }
    if (!Array.isArray(c.tickets)) {
      c.tickets = c.companyCode === "MYHR" ? seed.tickets : [];
      mutated = true;
    }
    if (Array.isArray(c.departments)) {
      c.departments.forEach((dept) => {
        if (!dept.level || !dept.level.trim()) {
          const parts = (dept.floorZone || "").split("\xB7").map((p) => p.trim()).filter(Boolean);
          dept.level = parts[0] || "Level 1";
          if (parts.length > 1 && dept.wing === void 0) {
            dept.wing = parts.slice(1).join(" \xB7 ");
          }
          dept.floorZone = dept.wing?.trim() ? `${dept.level} \xB7 ${dept.wing.trim()}` : dept.level;
          mutated = true;
        }
      });
    }
    if (!Array.isArray(c.levelLeavePolicies)) {
      const uniqueLevels = Array.from(
        new Set(
          (c.departments || []).map((d) => d.level?.trim()).filter((lvl) => Boolean(lvl))
        )
      );
      c.levelLeavePolicies = c.companyCode === "MYHR" ? seed.levelLeavePolicies : uniqueLevels.map((lvl) => ({
        level: lvl,
        casualTotal: 12,
        sickTotal: 8,
        earnedTotal: 15
      }));
      mutated = true;
    }
  });
  return mutated;
}
function companySortOrder(company) {
  if (company.id === "comp_myhr" || company.companyCode === "MYHR") return 0;
  const num = Number(company.id.replace("comp_", ""));
  return Number.isFinite(num) && num > 0 ? num : Date.now();
}
async function getOrCreatePgSecret(pool, name) {
  const generated = crypto.randomBytes(32).toString("hex");
  await pool.query(
    "INSERT INTO myhr_runtime_secrets (name, value) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING",
    [name, generated]
  );
  const res = await pool.query(
    "SELECT value FROM myhr_runtime_secrets WHERE name = $1 LIMIT 1",
    [name]
  );
  return res.rows[0]?.value || generated;
}
async function ensurePostgresReady() {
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
        runtimeSessionSecret = await getOrCreatePgSecret(pool, "session_secret");
      }
      if (!process.env.PASSWORD_VAULT_KEY?.trim()) {
        runtimeVaultKeyHex = await getOrCreatePgSecret(pool, "vault_key");
      }
      const countRes = await pool.query(
        "SELECT COUNT(*)::text AS cnt FROM myhr_companies"
      );
      if (Number(countRes.rows[0]?.cnt || "0") === 0) {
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
async function checkDatabaseHealth() {
  if (!DATABASE_URL) {
    return {
      ok: true,
      storage: IS_SERVERLESS ? "ephemeral-tmp" : "local-file"
    };
  }
  try {
    await ensurePostgresReady();
    await getPgPool().query("SELECT 1");
    return { ok: true, storage: "postgres" };
  } catch (err) {
    const pgErr = err;
    const code = String(pgErr?.code || "");
    const msg = String(pgErr?.message || "");
    console.error("Database health check failed:", code || msg);
    let issue = "database";
    if (code.includes("CERT") || code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" || /certificate|ssl|tls/i.test(msg)) {
      issue = "tls";
    } else if (code === "28P01" || code === "28000" || /password|auth/i.test(msg)) {
      issue = "auth";
    } else if (code === "ETIMEDOUT" || /timeout/i.test(msg)) {
      issue = "timeout";
    } else if (code === "ENOTFOUND" || code === "ECONNREFUSED" || code === "ENETUNREACH" || code === "EHOSTUNREACH") {
      issue = "network";
    }
    return { ok: false, storage: "postgres", issue };
  }
}
async function syncStoreFromPostgres() {
  if (!DATABASE_URL) return;
  await ensurePostgresReady();
  const pool = getPgPool();
  const res = await pool.query(
    "SELECT state_json FROM myhr_companies ORDER BY sort_order ASC, id ASC"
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
async function upsertCompanyToPostgres(state) {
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
      companySortOrder(state)
    ]
  );
}
function runWithDbContext(fn) {
  const context = {
    dirtyCompanyIds: /* @__PURE__ */ new Set(),
    flushed: false
  };
  const result = dbRequestStorage.run(context, fn);
  return { context, result };
}
function getDbRequestContext() {
  return dbRequestStorage.getStore();
}
async function flushDirtyCompanies(context) {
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
function markCompanyDirty(companyId) {
  if (!DATABASE_URL) return;
  const ctx = dbRequestStorage.getStore();
  if (ctx) {
    ctx.dirtyCompanyIds.add(companyId);
    ctx.flushed = false;
  } else {
    const company = cachedStore?.companies.find((c) => c.id === companyId);
    if (company) {
      void upsertCompanyToPostgres(company).catch((err) => {
        console.error("Failed to persist company state:", err);
      });
    }
  }
}
async function getAdminResetRecord(key) {
  if (!DATABASE_URL) {
    return localAdminResetStore.get(key) || null;
  }
  await ensurePostgresReady();
  const res = await getPgPool().query(
    "SELECT code_hash, expires_at::text, attempts FROM myhr_admin_resets WHERE reset_key = $1 LIMIT 1",
    [key]
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    codeHash: row.code_hash,
    expiresAt: Number(row.expires_at),
    attempts: row.attempts
  };
}
async function setAdminResetRecord(key, entry) {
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
async function deleteAdminResetRecord(key) {
  if (!DATABASE_URL) {
    localAdminResetStore.delete(key);
    return;
  }
  await ensurePostgresReady();
  await getPgPool().query("DELETE FROM myhr_admin_resets WHERE reset_key = $1", [
    key
  ]);
}
function writeLocalStoreFile(store) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 448 });
  } else {
    try {
      fs.chmodSync(DATA_DIR, 448);
    } catch {
    }
  }
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), {
    encoding: "utf-8",
    mode: 384
  });
  fs.renameSync(tmpFile, DB_FILE);
  try {
    fs.chmodSync(DB_FILE, 384);
  } catch {
  }
}
function getStore() {
  if (cachedStore) return cachedStore;
  if (DATABASE_URL) {
    cachedStore = { companies: [createInitialState()] };
    return cachedStore;
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 448 });
  } else {
    try {
      fs.chmodSync(DATA_DIR, 448);
    } catch {
    }
  }
  if (fs.existsSync(DB_FILE)) {
    try {
      fs.chmodSync(DB_FILE, 384);
    } catch {
    }
    try {
      const raw = fs.readFileSync(DB_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.companies) && parsed.companies.length > 0) {
        const mutated = migrateCompaniesArray(parsed.companies);
        cachedStore = parsed;
        if (mutated) saveStore(cachedStore);
        return cachedStore;
      }
      if (parsed.settings && Array.isArray(parsed.employees)) {
        const migrated = {
          ...parsed,
          id: "comp_myhr",
          companyCode: parsed.settings.companyCode || "MYHR",
          settings: {
            ...parsed.settings,
            companyCode: parsed.settings.companyCode || "MYHR"
          },
          levelLeavePolicies: parsed.levelLeavePolicies || createInitialState().levelLeavePolicies,
          jobs: parsed.jobs || [],
          candidates: parsed.candidates || [],
          expenses: parsed.expenses || [],
          goals: parsed.goals || [],
          kudos: parsed.kudos || [],
          polls: parsed.polls || [],
          assets: parsed.assets || [],
          tickets: parsed.tickets || []
        };
        cachedStore = { companies: [migrated] };
        saveStore(cachedStore);
        return cachedStore;
      }
    } catch {
    }
  }
  cachedStore = { companies: [createInitialState()] };
  saveStore(cachedStore);
  return cachedStore;
}
function saveStore(store) {
  cachedStore = store;
  if (DATABASE_URL) {
    for (const company of store.companies) {
      markCompanyDirty(company.id);
    }
    return;
  }
  writeLocalStoreFile(store);
}
function findCompanyExact(idOrCode) {
  const store = getStore();
  const norm = idOrCode.trim().toUpperCase();
  return store.companies.find(
    (c) => c.id === idOrCode || c.companyCode.toUpperCase() === norm
  );
}
function createNewCompanyWorkspace(params) {
  const store = getStore();
  const today = /* @__PURE__ */ new Date();
  const y = today.getFullYear();
  const code = params.companyCode.trim().toUpperCase();
  const adminId = `emp_admin_${Date.now()}`;
  const workspace = {
    id: `comp_${Date.now()}`,
    companyCode: code,
    settings: {
      companyCode: code,
      companyName: params.companyName.trim().slice(0, 80),
      logoUrl: "",
      tagline: "Unified People, Attendance & Payroll Workspace",
      legalName: params.companyName.trim().slice(0, 120),
      companyType: "Private Limited",
      industry: "",
      foundedYear: String(y),
      website: "",
      supportEmail: params.adminEmail.trim().slice(0, 120),
      contactPhone: "",
      cinNumber: "",
      gstNumber: "",
      companyPanNumber: "",
      tanNumber: "",
      aboutCompany: "",
      headquartersName: params.headquartersName.trim().slice(0, 80),
      address: params.address.trim().slice(0, 200),
      latitude: typeof params.latitude === "number" ? params.latitude : 12.9716,
      longitude: typeof params.longitude === "number" ? params.longitude : 77.5946,
      radiusMeters: 25,
      shiftStartTime: "09:30",
      lateCutoffTime: "09:45",
      shiftEndTime: "18:30",
      workingDays: [1, 2, 3, 4, 5]
    },
    employees: [
      {
        id: adminId,
        employeeCode: "ADMIN-001",
        passwordHash: hashPassword(params.adminPassword.trim()),
        passwordVault: encryptPasswordVault(params.adminPassword.trim()),
        fullName: params.adminName.trim().slice(0, 80),
        email: params.adminEmail.trim().slice(0, 120),
        personalEmail: params.adminEmail.trim().slice(0, 120),
        phone: "+91 98000 00000",
        emergencyContactName: "HR Emergency Desk",
        emergencyContactPhone: "+91 98000 00001",
        bloodGroup: "O+",
        address: params.address.trim().slice(0, 200),
        department: "Executive & Operations",
        designation: "Workspace Administrator",
        role: "ADMIN",
        reportingManagerId: null,
        officeBranch: params.headquartersName.trim().slice(0, 80),
        joiningDate: getLocalDateStr(),
        avatarUrl: "/src/assets/images/avatar_admin_1797263256578.jpg",
        workMode: "ONSITE",
        isWfhExempt: false,
        shiftName: "General Day Shift",
        shiftStartTime: "09:30",
        shiftEndTime: "18:30",
        status: "ACTIVE",
        salary: {
          basic: 9e4,
          hra: 36e3,
          specialAllowance: 25e3,
          conveyance: 4e3,
          pfDeduction: 10800,
          professionalTax: 200,
          tds: 16e3,
          bankName: "Corporate Payroll Bank",
          accountLast4: "1001",
          panMasked: "ABCDE****A",
          uanNumber: "100900000001",
          currency: "INR"
        }
      }
    ],
    attendance: [],
    leaveRequests: [],
    wfhRequests: [],
    departments: [
      {
        id: `dept_exec_${Date.now()}`,
        name: "Executive & Operations",
        code: "OPS",
        headEmployeeId: adminId,
        headName: params.adminName.trim().slice(0, 80),
        level: "Level 3",
        wing: "Main Wing",
        floorZone: "Level 3 \xB7 Main Wing",
        description: "Company administration, operations, and workforce governance."
      },
      {
        id: `dept_eng_${Date.now() + 1}`,
        name: "Engineering",
        code: "ENG",
        headEmployeeId: null,
        headName: "Unassigned",
        level: "Level 2",
        wing: "Tech Bay",
        floorZone: "Level 2 \xB7 Tech Bay",
        description: "Software engineering, product delivery, and technical support."
      },
      {
        id: `dept_hr_${Date.now() + 2}`,
        name: "People Operations",
        code: "HR",
        headEmployeeId: null,
        headName: "Unassigned",
        level: "Level 1",
        wing: "Atrium Suite",
        floorZone: "Level 1 \xB7 Atrium Suite",
        description: "HR, payroll management, and employee onboarding."
      }
    ],
    levelLeavePolicies: [
      { level: "Level 3", casualTotal: 15, sickTotal: 10, earnedTotal: 18 },
      { level: "Level 2", casualTotal: 12, sickTotal: 8, earnedTotal: 15 },
      { level: "Level 1", casualTotal: 10, sickTotal: 6, earnedTotal: 12 }
    ],
    branches: [
      {
        id: `br_hq_${Date.now()}`,
        name: params.headquartersName.trim().slice(0, 80),
        city: "Headquarters",
        address: params.address.trim().slice(0, 200),
        capacity: 100,
        facilities: ["GPS Geofenced Attendance (25m)", "Meeting Rooms"],
        isHeadquarters: true
      }
    ],
    holidays: [
      { id: `hol_1_${Date.now()}`, date: `${y}-01-26`, name: "Republic Day", type: "NATIONAL" },
      { id: `hol_2_${Date.now()}`, date: `${y}-08-15`, name: "Independence Day", type: "NATIONAL" },
      { id: `hol_3_${Date.now()}`, date: `${y}-12-25`, name: "Christmas Day", type: "COMPANY" },
      { id: `hol_4_${Date.now()}`, date: `${y + 1}-01-01`, name: "New Year Day", type: "COMPANY" }
    ],
    announcements: [
      {
        id: `ann_welcome_${Date.now()}`,
        title: `Welcome to ${params.companyName.trim()} on MyHR`,
        body: "Your company portal is active. Add employees in Admin Console, configure your 20\u2013150m office premises circle, and begin tracking attendance.",
        category: "GENERAL",
        authorName: params.adminName.trim().slice(0, 80),
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      }
    ],
    jobs: [],
    candidates: [],
    expenses: [],
    goals: [],
    kudos: [],
    polls: [
      {
        id: `poll_welcome_${Date.now()}`,
        question: "Which office wellness initiative should we prioritize this quarter?",
        options: [
          { id: "opt_1", label: "Flexible Friday Hours", votes: 0 },
          { id: "opt_2", label: "Monthly Team Lunch", votes: 0 },
          { id: "opt_3", label: "Learning & Certification Stipend", votes: 0 }
        ],
        votedEmployeeIds: [],
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      }
    ],
    assets: [],
    tickets: []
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
function getDb() {
  return getStore().companies[0];
}
function saveDb(state) {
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
function getTodayPresence(db, employee, todayStr) {
  const rec = db.attendance.find(
    (a) => a.employeeId === employee.id && a.date === todayStr
  );
  if (rec) {
    if (rec.status === "LEAVE") return "ON_LEAVE";
    if (rec.checkOutTime) return "CHECKED_OUT";
    if (rec.isWfh || rec.status === "WFH") return "WFH";
    if (rec.checkInTime) return "IN_OFFICE";
  }
  const approvedLeaveToday = db.leaveRequests.find(
    (l) => l.employeeId === employee.id && l.status === "APPROVED" && l.startDate <= todayStr && l.endDate >= todayStr
  );
  if (approvedLeaveToday) return "ON_LEAVE";
  return "NOT_IN_YET";
}
function toPublicEmployee(db, emp) {
  const todayStr = getLocalDateStr();
  const manager = emp.reportingManagerId ? db.employees.find((e) => e.id === emp.reportingManagerId) : void 0;
  const dept = db.departments.find((d) => d.name === emp.department);
  return {
    id: emp.id,
    employeeCode: emp.employeeCode,
    fullName: emp.fullName,
    email: emp.email,
    phone: emp.phone,
    department: emp.department,
    level: emp.level?.trim() || dept?.level || void 0,
    designation: emp.designation,
    role: emp.role,
    reportingManagerId: emp.reportingManagerId,
    reportingManagerName: manager ? manager.fullName : "Board / Executive",
    officeBranch: emp.officeBranch,
    joiningDate: emp.joiningDate,
    avatarUrl: emp.avatarUrl,
    ...emp.gender ? { gender: emp.gender } : {},
    workMode: emp.workMode,
    isWfhExempt: emp.isWfhExempt,
    shiftName: emp.shiftName,
    shiftStartTime: emp.shiftStartTime,
    shiftEndTime: emp.shiftEndTime,
    status: emp.status,
    todayStatus: getTodayPresence(db, emp, todayStr),
    loginEnabled: Boolean(emp.passwordHash) || emp.employeeCode === "ADMIN-001" && Boolean(process.env.ADMIN_PASSCODE?.trim())
  };
}
function toPrivateEmployee(db, emp, includeSalary) {
  const pub = toPublicEmployee(db, emp);
  return {
    ...pub,
    personalEmail: emp.personalEmail,
    emergencyContactName: emp.emergencyContactName,
    emergencyContactPhone: emp.emergencyContactPhone,
    bloodGroup: emp.bloodGroup,
    ...emp.nationality ? { nationality: emp.nationality } : {},
    address: emp.address,
    ...includeSalary && emp.panNumber ? { panNumber: emp.panNumber } : {},
    ...includeSalary && emp.aadhaarNumber ? { aadhaarNumber: emp.aadhaarNumber } : {},
    ...includeSalary ? { salary: emp.salary } : {},
    ...includeSalary ? { leaveOverride: emp.leaveOverride ?? null } : {},
    ...includeSalary ? { editedSharedFields: emp.editedSharedFields ?? [] } : {}
  };
}
function isWfhAllowedForDate(db, emp, dateStr) {
  if (emp.isWfhExempt || emp.workMode === "WFH") return true;
  return db.wfhRequests.some(
    (w) => w.employeeId === emp.id && w.status === "APPROVED" && w.startDate <= dateStr && w.endDate >= dateStr
  );
}

// server/excel.ts
function sanitizeExcelCell(val) {
  const str = (val ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}
async function generateMonthlyAttendanceWorkbook(db, year, month) {
  const ExcelJSImport = await import("exceljs");
  const ExcelJS = ExcelJSImport.default ?? ExcelJSImport;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "MyHR Portal";
  workbook.created = /* @__PURE__ */ new Date();
  const monthNames = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December"
  ];
  const monthLabel = `${monthNames[month - 1]} ${year}`;
  const daysInMonth = new Date(year, month, 0).getDate();
  const sheet = workbook.addWorksheet(`Attendance ${month}-${year}`, {
    views: [{ state: "frozen", xSplit: 4, ySplit: 4 }]
  });
  sheet.mergeCells(1, 1, 1, 4 + daysInMonth + 5);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = sanitizeExcelCell(
    `${db.settings.companyName} \u2014 Monthly Attendance Register (${monthLabel})`
  );
  titleCell.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FF0F172A" } };
  titleCell.alignment = { vertical: "middle", horizontal: "left" };
  sheet.getRow(1).height = 28;
  sheet.getCell(2, 1).value = "Legend:";
  sheet.getCell(2, 1).font = { bold: true, size: 10 };
  const legendItems = [
    { col: 2, text: "P = Present", bg: "FFD1FAE5", fg: "FF065F46" },
    { col: 3, text: "L = Late Login (Yellow)", bg: "FFFEF08A", fg: "FF854D0E" },
    { col: 4, text: "A = Absent (Red)", bg: "FFFECACA", fg: "FF991B1B" },
    { col: 5, text: "WFH = Work From Home", bg: "FFDBEAFE", fg: "FF1E40AF" },
    { col: 6, text: "LV = Leave", bg: "FFE2E8F0", fg: "FF334155" }
  ];
  for (const item of legendItems) {
    const cell = sheet.getCell(2, item.col);
    cell.value = item.text;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: item.bg } };
    cell.font = { size: 9, bold: true, color: { argb: item.fg } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
  }
  sheet.getRow(2).height = 20;
  const headers = ["Employee ID", "Full Name", "Department", "Designation"];
  for (let d = 1; d <= daysInMonth; d++) {
    headers.push(String(d).padStart(2, "0"));
  }
  headers.push("Present", "Late", "Absent", "WFH", "Leave");
  const headerRow = sheet.getRow(4);
  headerRow.values = headers;
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
    cell.font = { size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
      left: { style: "thin", color: { argb: "FF334155" } },
      right: { style: "thin", color: { argb: "FF334155" } }
    };
  });
  const holidayMap = /* @__PURE__ */ new Map();
  for (const h of db.holidays) {
    holidayMap.set(h.date, h.name);
  }
  const now = /* @__PURE__ */ new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  db.employees.forEach((emp, empIndex) => {
    const rowNum = 5 + empIndex;
    const row = sheet.getRow(rowNum);
    row.height = 22;
    row.getCell(1).value = sanitizeExcelCell(emp.employeeCode);
    row.getCell(2).value = sanitizeExcelCell(emp.fullName);
    row.getCell(3).value = sanitizeExcelCell(emp.department);
    row.getCell(4).value = sanitizeExcelCell(emp.designation);
    for (let c = 1; c <= 4; c++) {
      row.getCell(c).font = { size: 10, bold: c <= 2, color: { argb: "FF0F172A" } };
      row.getCell(c).alignment = { vertical: "middle", horizontal: "left" };
      row.getCell(c).border = {
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } }
      };
    }
    let countPresent = 0;
    let countLate = 0;
    let countAbsent = 0;
    let countWfh = 0;
    let countLeave = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const colIdx = 4 + d;
      const cell = row.getCell(colIdx);
      const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const dow = new Date(year, month - 1, d).getDay();
      const rec = db.attendance.find(
        (a) => a.employeeId === emp.id && a.date === dateStr
      );
      const approvedLeave = db.leaveRequests.find(
        (l) => l.employeeId === emp.id && l.status === "APPROVED" && l.startDate <= dateStr && l.endDate >= dateStr
      );
      let code = "";
      let bg = "FFFFFFFF";
      let fg = "FF475569";
      let isBold = false;
      if (holidayMap.has(dateStr)) {
        code = "H";
        bg = "FFF1F5F9";
        fg = "FF64748B";
      } else if (dow === 0 || dow === 6) {
        code = "WO";
        bg = "FFF8FAFC";
        fg = "FF94A3B8";
      } else if (rec) {
        if (rec.status === "ABSENT") {
          code = "A";
          bg = "FFFECACA";
          fg = "FF991B1B";
          isBold = true;
          countAbsent++;
        } else if (rec.status === "LATE") {
          code = "L";
          bg = "FFFEF08A";
          fg = "FF854D0E";
          isBold = true;
          countLate++;
        } else if (rec.status === "WFH") {
          code = "WFH";
          bg = "FFDBEAFE";
          fg = "FF1E40AF";
          isBold = true;
          countWfh++;
        } else if (rec.status === "LEAVE") {
          code = "LV";
          bg = "FFE2E8F0";
          fg = "FF334155";
          countLeave++;
        } else {
          code = "P";
          bg = "FFD1FAE5";
          fg = "FF065F46";
          countPresent++;
        }
      } else if (approvedLeave) {
        code = "LV";
        bg = "FFE2E8F0";
        fg = "FF334155";
        countLeave++;
      } else if (dateStr < todayStr) {
        code = "A";
        bg = "FFFECACA";
        fg = "FF991B1B";
        isBold = true;
        countAbsent++;
      } else {
        code = "-";
        bg = "FFFFFFFF";
        fg = "FFCBD5E1";
      }
      cell.value = code;
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
      cell.font = { size: 9, bold: isBold, color: { argb: fg } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } }
      };
    }
    const totals = [countPresent, countLate, countAbsent, countWfh, countLeave];
    const totalColors = ["FF065F46", "FF854D0E", "FF991B1B", "FF1E40AF", "FF334155"];
    totals.forEach((val, idx) => {
      const cell = row.getCell(4 + daysInMonth + 1 + idx);
      cell.value = val;
      cell.font = { size: 10, bold: true, color: { argb: totalColors[idx] } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
      cell.border = {
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } }
      };
    });
  });
  sheet.getColumn(1).width = 14;
  sheet.getColumn(2).width = 22;
  sheet.getColumn(3).width = 22;
  sheet.getColumn(4).width = 26;
  for (let d = 1; d <= daysInMonth; d++) {
    sheet.getColumn(4 + d).width = 5.5;
  }
  for (let t = 1; t <= 5; t++) {
    sheet.getColumn(4 + daysInMonth + t).width = 9;
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

// server/mailer.ts
import crypto2 from "node:crypto";
import dns from "node:dns/promises";
import nodemailer from "nodemailer";
var PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
var AADHAAR_REGEX = /^\d{12}$/;
var UAN_REGEX = /^\d{12}$/;
var WORK_EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
function escapeHtml(raw) {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function getSafePortalUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
  }
  return "https://localhost";
}
async function checkEmailDomainMx(email) {
  const parts = email.trim().split("@");
  if (parts.length !== 2) return { mxVerified: false };
  const domain = parts[1].toLowerCase();
  try {
    const mxPromise = dns.resolveMx(domain);
    const timeoutPromise = new Promise(
      (_, reject) => setTimeout(() => reject(new Error("DNS MX timeout")), 1500)
    );
    const records = await Promise.race([mxPromise, timeoutPromise]);
    if (Array.isArray(records) && records.length > 0) {
      const sorted = [...records].sort((a, b) => a.priority - b.priority);
      return { mxVerified: true, mxHost: sorted[0].exchange };
    }
    return { mxVerified: false };
  } catch {
    return { mxVerified: false };
  }
}
async function dispatchPortalRegistrationConfirmation(params) {
  const subject = `Welcome to ${params.companyName} \u2014 Portal Registration Confirmed (${params.employeeCode})`;
  const sentAt = (/* @__PURE__ */ new Date()).toISOString();
  const id = `prc_${Date.now()}_${crypto2.randomBytes(3).toString("hex")}`;
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpFrom = process.env.SMTP_FROM?.trim() || smtpUser || `no-reply@${params.companyCode.toLowerCase()}.myhr.local`;
  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number.isFinite(smtpPort) ? smtpPort : 587,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass
        }
      });
      const safePortalUrl = getSafePortalUrl(params.portalUrl);
      const htmlCompanyName = escapeHtml(params.companyName);
      const htmlRecipientEmail = escapeHtml(params.recipientEmail);
      const htmlCompanyCode = escapeHtml(params.companyCode);
      const htmlEmployeeCode = escapeHtml(params.employeeCode);
      const htmlDesignation = escapeHtml(params.designation);
      const htmlDepartment = escapeHtml(params.department);
      const htmlJoiningDate = escapeHtml(params.joiningDate);
      const htmlPortalUrl = escapeHtml(safePortalUrl);
      const info = await transporter.sendMail({
        from: smtpFrom,
        to: params.recipientEmail,
        subject,
        text: [
          `Hello ${params.fullName},`,
          "",
          `Your employee profile has been registered into the ${params.companyName} MyHR Portal.`,
          "",
          `Company Code: ${params.companyCode}`,
          `Employee ID: ${params.employeeCode}`,
          `Work Email: ${params.recipientEmail}`,
          `Designation: ${params.designation} (${params.department})`,
          `Official DOJ: ${params.joiningDate}`,
          `Portal URL: ${safePortalUrl}`,
          "",
          "Please sign in with your Employee ID and the initial password provided by your HR/Admin team."
        ].join("\n"),
        html: `
          <div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="margin:0 0 8px;color:#0f172a;">Welcome to ${htmlCompanyName}</h2>
            <p style="margin:0 0 16px;color:#475569;font-size:14px;">
              Your work email <strong>${htmlRecipientEmail}</strong> has been verified and registered into the company portal.
            </p>
            <table style="width:100%;border-collapse:collapse;font-size:13px;background:#f8fafc;border-radius:8px;">
              <tr><td style="padding:8px 12px;color:#64748b;">Company Code</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${htmlCompanyCode}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;">Employee ID</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${htmlEmployeeCode}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;">Designation</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${htmlDesignation} (${htmlDepartment})</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;">Actual DOJ</td><td style="padding:8px 12px;font-weight:600;color:#0f172a;">${htmlJoiningDate}</td></tr>
              <tr><td style="padding:8px 12px;color:#64748b;">Portal URL</td><td style="padding:8px 12px;"><a href="${htmlPortalUrl}" style="color:#0d9488;">${htmlPortalUrl}</a></td></tr>
            </table>
          </div>
        `
      });
      return {
        id,
        employeeId: params.employeeId,
        employeeCode: params.employeeCode,
        fullName: params.fullName,
        recipientEmail: params.recipientEmail,
        companyName: params.companyName,
        companyCode: params.companyCode,
        joiningDate: params.joiningDate,
        subject,
        deliveryMode: "SMTP",
        status: "SENT",
        portalUrl: safePortalUrl,
        sentAt,
        messageId: info.messageId
      };
    } catch {
      console.error("SMTP registration confirmation delivery failed.");
    }
  }
  return {
    id,
    employeeId: params.employeeId,
    employeeCode: params.employeeCode,
    fullName: params.fullName,
    recipientEmail: params.recipientEmail,
    companyName: params.companyName,
    companyCode: params.companyCode,
    joiningDate: params.joiningDate,
    subject,
    deliveryMode: "PORTAL_CONFIRMATION",
    status: "CONFIRMED_IN_PORTAL",
    portalUrl: params.portalUrl,
    sentAt
  };
}
function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()
  );
}
async function dispatchAdminPasswordResetCode(params) {
  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  const smtpFrom = process.env.SMTP_FROM?.trim() || smtpUser || `no-reply@${params.companyCode.toLowerCase()}.myhr.local`;
  if (!smtpHost || !smtpUser || !smtpPass) {
    return false;
  }
  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: Number.isFinite(smtpPort) ? smtpPort : 587,
      secure: smtpPort === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass
      }
    });
    const safePortalUrl = getSafePortalUrl(params.portalUrl);
    const htmlCompanyName = escapeHtml(params.companyName);
    const htmlCompanyCode = escapeHtml(params.companyCode);
    const htmlFullName = escapeHtml(params.fullName);
    const htmlEmployeeCode = escapeHtml(params.employeeCode);
    const htmlResetCode = escapeHtml(params.resetCode);
    const htmlPortalUrl = escapeHtml(safePortalUrl);
    await transporter.sendMail({
      from: smtpFrom,
      to: params.recipientEmail,
      subject: `MyHR Admin Password Reset Code (${params.companyCode})`,
      text: [
        `Hello ${params.fullName},`,
        "",
        `A password reset was requested for the Administrator account (${params.employeeCode}) of ${params.companyName} (${params.companyCode}).`,
        "",
        `Your 6-digit verification code is: ${params.resetCode}`,
        "",
        "This code expires in 10 minutes. If you did not request this reset, you can safely ignore this email.",
        `Portal URL: ${safePortalUrl}`
      ].join("\n"),
      html: `
        <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="margin:0 0 8px;color:#0f172a;">Admin Password Reset</h2>
          <p style="margin:0 0 16px;color:#475569;font-size:14px;">
            Hello ${htmlFullName}, a password reset was requested for Administrator ID
            <strong>${htmlEmployeeCode}</strong> in <strong>${htmlCompanyName}</strong> (${htmlCompanyCode}).
          </p>
          <div style="background:#f0fdfa;border:1px solid #99f6e4;border-radius:10px;padding:16px;text-align:center;margin:16px 0;">
            <span style="font-family:monospace;font-size:28px;font-weight:700;letter-spacing:6px;color:#0f766e;">${htmlResetCode}</span>
          </div>
          <p style="margin:0 0 12px;color:#475569;font-size:12px;">
            This verification code expires in <strong>10 minutes</strong>. If you did not request this reset, you can ignore this email.
          </p>
          <p style="margin:0;color:#64748b;font-size:12px;">
            Portal: <a href="${htmlPortalUrl}" style="color:#0d9488;">${htmlPortalUrl}</a>
          </p>
        </div>
      `
    });
    return true;
  } catch {
    console.error("SMTP admin password reset delivery failed.");
    return false;
  }
}

// src/lib/payrollTaxEngine.ts
var round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
var ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen"
];
var TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety"
];
function twoDigitWords(n) {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}
function threeDigitWords(n) {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts = [];
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (rem > 0) parts.push(twoDigitWords(rem));
  return parts.join(" ");
}
function numberToIndianWords(amount, currency = "INR") {
  const whole = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
  const unitName = currency === "INR" ? "Rupees" : currency;
  if (whole === 0) return `Zero ${unitName} only`;
  const crore = Math.floor(whole / 1e7);
  const lakh = Math.floor(whole % 1e7 / 1e5);
  const thousand = Math.floor(whole % 1e5 / 1e3);
  const rest = whole % 1e3;
  const parts = [];
  if (crore > 0) {
    parts.push(`${crore < 100 ? twoDigitWords(crore) : threeDigitWords(crore)} Crore`);
  }
  if (lakh > 0) parts.push(`${twoDigitWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitWords(thousand)} Thousand`);
  if (rest > 0) {
    const h = Math.floor(rest / 100);
    const rem = rest % 100;
    if (h > 0 && rem > 0) {
      parts.push(`${ONES[h]} Hundred and ${twoDigitWords(rem)}`);
    } else if (h > 0) {
      parts.push(`${ONES[h]} Hundred`);
    } else if (parts.length > 0) {
      parts.push(`and ${twoDigitWords(rem)}`);
    } else {
      parts.push(twoDigitWords(rem));
    }
  }
  return `${parts.join(" ")} ${unitName} only`;
}
var MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];
function getDaysInCalendarMonth(year, month) {
  return new Date(year, month, 0).getDate();
}
function getFinancialYearInfo(monthStr) {
  const match = /^(\d{4})-(\d{2})$/.exec((monthStr || "").trim());
  const now = /* @__PURE__ */ new Date();
  const year = match ? Number(match[1]) : now.getFullYear();
  const month = match ? Number(match[2]) : now.getMonth() + 1;
  const fyStartYear = month >= 4 ? year : year - 1;
  const fyEndYear = fyStartYear + 1;
  const months = [];
  for (let i = 0; i < 12; i++) {
    const m = (3 + i) % 12 + 1;
    const y = m >= 4 ? fyStartYear : fyEndYear;
    const mStr = `${y}-${String(m).padStart(2, "0")}`;
    months.push({
      monthStr: mStr,
      label: `${MONTH_SHORT[m - 1]} ${y}`,
      shortLabel: `${MONTH_SHORT[m - 1]} ${y}`,
      year: y,
      month: m,
      daysInMonth: getDaysInCalendarMonth(y, m)
    });
  }
  return {
    fyStartYear,
    fyEndYear,
    fyLabel: `FY: ${fyStartYear}-${fyEndYear}`,
    months
  };
}
function defaultTaxProfile(sal) {
  const tp = sal?.taxProfile || {};
  return {
    taxRegime: tp.taxRegime === "OLD" ? "OLD" : "NEW",
    seniority: tp.seniority === "SENIOR" || tp.seniority === "SUPER_SENIOR" ? tp.seniority : "GENERAL",
    tdsMode: tp.tdsMode === "MANUAL" ? "MANUAL" : "AUTO",
    annualBonusOrArrears: Math.max(0, Number(tp.annualBonusOrArrears || 0)),
    perquisites17_2: Math.max(0, Number(tp.perquisites17_2 || 0)),
    profitsInLieu17_3: Math.max(0, Number(tp.profitsInLieu17_3 || 0)),
    otherEmployerSalary1_e: Math.max(0, Number(tp.otherEmployerSalary1_e || 0)),
    otherEmployerTdsPaid: Math.max(0, Number(tp.otherEmployerTdsPaid || 0)),
    sec10_5_lta: Math.max(0, Number(tp.sec10_5_lta || 0)),
    sec10_10_gratuity: Math.max(0, Number(tp.sec10_10_gratuity || 0)),
    sec10_10A_pension: Math.max(0, Number(tp.sec10_10A_pension || 0)),
    sec10_10AA_leaveEncashment: Math.max(
      0,
      Number(tp.sec10_10AA_leaveEncashment || 0)
    ),
    sec10_13A_hra: Math.max(0, Number(tp.sec10_13A_hra || 0)),
    sec10_other: Math.max(0, Number(tp.sec10_other || 0)),
    sec19_entertainmentAllowance: Math.max(
      0,
      Number(tp.sec19_entertainmentAllowance || 0)
    ),
    sec19_professionalTax: tp.sec19_professionalTax === null || tp.sec19_professionalTax === void 0 ? null : Math.max(0, Number(tp.sec19_professionalTax)),
    otherIncomeHouseProperty7_a: Number(tp.otherIncomeHouseProperty7_a || 0),
    otherIncomeOtherSources7_b: Math.max(
      0,
      Number(tp.otherIncomeOtherSources7_b || 0)
    ),
    chap6A_123_licPfPpf: Math.max(0, Number(tp.chap6A_123_licPfPpf || 0)),
    chap6A_123_pensionFund: Math.max(0, Number(tp.chap6A_123_pensionFund || 0)),
    chap6A_124_npsTaxpayer: Math.max(0, Number(tp.chap6A_124_npsTaxpayer || 0)),
    chap6A_124_npsNotified1B: Math.max(
      0,
      Number(tp.chap6A_124_npsNotified1B || 0)
    ),
    chap6A_124_npsEmployer: Math.max(0, Number(tp.chap6A_124_npsEmployer || 0)),
    chap6A_126_healthInsurance: Math.max(
      0,
      Number(tp.chap6A_126_healthInsurance || 0)
    ),
    chap6A_129_higherEduLoan: Math.max(
      0,
      Number(tp.chap6A_129_higherEduLoan || 0)
    ),
    chap6A_133_donationsGross: Math.max(
      0,
      Number(tp.chap6A_133_donationsGross || 0)
    ),
    chap6A_133_donationsQualifying: Math.max(
      0,
      Number(tp.chap6A_133_donationsQualifying || 0)
    ),
    chap6A_133_donationsDeductible: Math.max(
      0,
      Number(tp.chap6A_133_donationsDeductible || 0)
    ),
    chap6A_153_savingsInterest: Math.max(
      0,
      Number(tp.chap6A_153_savingsInterest || 0)
    ),
    chap6A_otherProvision: Math.max(0, Number(tp.chap6A_otherProvision || 0)),
    reliefSec89: Math.max(0, Number(tp.reliefSec89 || 0)),
    monthlyTdsOverrides: tp.monthlyTdsOverrides || {},
    monthlyAttendanceOverrides: tp.monthlyAttendanceOverrides || {}
  };
}
function calculateNewRegimeSlabTax(income) {
  const slabs = [
    { from: 0, to: 4e5, rate: 0, label: "Up to \u20B94,00,000" },
    { from: 4e5, to: 8e5, rate: 0.05, label: "\u20B94,00,001 \u2013 \u20B98,00,000" },
    { from: 8e5, to: 12e5, rate: 0.1, label: "\u20B98,00,001 \u2013 \u20B912,00,000" },
    { from: 12e5, to: 16e5, rate: 0.15, label: "\u20B912,00,001 \u2013 \u20B916,00,000" },
    { from: 16e5, to: 2e6, rate: 0.2, label: "\u20B916,00,001 \u2013 \u20B920,00,000" },
    { from: 2e6, to: 24e5, rate: 0.25, label: "\u20B920,00,001 \u2013 \u20B924,00,000" },
    { from: 24e5, to: Infinity, rate: 0.3, label: "Above \u20B924,00,000" }
  ];
  let total = 0;
  const breakdown = [];
  for (const s of slabs) {
    const taxableInSlab = Math.max(0, Math.min(income, s.to) - s.from);
    const tax = round2(taxableInSlab * s.rate);
    if (taxableInSlab > 0 || s.from === 0) {
      breakdown.push({
        label: s.label,
        taxableInSlab,
        ratePct: s.rate * 100,
        tax
      });
    }
    total += tax;
  }
  return { total: Math.round(total), breakdown };
}
function calculateOldRegimeSlabTax(income, seniority) {
  const exemptLimit = seniority === "SUPER_SENIOR" ? 5e5 : seniority === "SENIOR" ? 3e5 : 25e4;
  const slabs = exemptLimit >= 5e5 ? [
    { from: 0, to: 5e5, rate: 0, label: "Up to \u20B95,00,000" },
    { from: 5e5, to: 1e6, rate: 0.2, label: "\u20B95,00,001 \u2013 \u20B910,00,000" },
    { from: 1e6, to: Infinity, rate: 0.3, label: "Above \u20B910,00,000" }
  ] : [
    {
      from: 0,
      to: exemptLimit,
      rate: 0,
      label: `Up to \u20B9${exemptLimit.toLocaleString("en-IN")}`
    },
    {
      from: exemptLimit,
      to: 5e5,
      rate: 0.05,
      label: `\u20B9${(exemptLimit + 1).toLocaleString("en-IN")} \u2013 \u20B95,00,000`
    },
    { from: 5e5, to: 1e6, rate: 0.2, label: "\u20B95,00,001 \u2013 \u20B910,00,000" },
    { from: 1e6, to: Infinity, rate: 0.3, label: "Above \u20B910,00,000" }
  ];
  let total = 0;
  const breakdown = [];
  for (const s of slabs) {
    const taxableInSlab = Math.max(0, Math.min(income, s.to) - s.from);
    const tax = round2(taxableInSlab * s.rate);
    if (taxableInSlab > 0 || s.from === 0) {
      breakdown.push({
        label: s.label,
        taxableInSlab,
        ratePct: s.rate * 100,
        tax
      });
    }
    total += tax;
  }
  return { total: Math.round(total), breakdown };
}
function calculateSurchargeWithMarginalRelief(income, taxAfterRebate, regime, seniority) {
  if (income <= 5e6 || taxAfterRebate <= 0) return 0;
  const tiers = [
    { threshold: 5e6, rate: 0.1 },
    { threshold: 1e7, rate: 0.15 },
    { threshold: 2e7, rate: 0.25 },
    { threshold: 5e7, rate: regime === "NEW" ? 0.25 : 0.37 }
  ];
  let activeTier = tiers[0];
  for (const t of tiers) {
    if (income > t.threshold) activeTier = t;
  }
  const rawSurcharge = Math.round(taxAfterRebate * activeTier.rate);
  const thresholdTaxBase = regime === "NEW" ? calculateNewRegimeSlabTax(activeTier.threshold).total : calculateOldRegimeSlabTax(activeTier.threshold, seniority).total;
  const prevTierRate = activeTier.threshold === 5e6 ? 0 : activeTier.threshold === 1e7 ? 0.1 : activeTier.threshold === 2e7 ? 0.15 : 0.25;
  const thresholdTaxWithPrevSurcharge = Math.round(
    thresholdTaxBase * (1 + prevTierRate)
  );
  const maxAllowedTaxPlusSurcharge = thresholdTaxWithPrevSurcharge + (income - activeTier.threshold);
  const cappedTotal = Math.min(
    taxAfterRebate + rawSurcharge,
    maxAllowedTaxPlusSurcharge
  );
  return Math.max(0, Math.round(cappedTotal - taxAfterRebate));
}
function computeMonthUnpaidAndAbsentDays(monthStr, joiningDate, daysInMonth, attendance, leaves, override) {
  const totalWorkingDays = override?.totalWorkingDays !== void 0 && Number.isFinite(override.totalWorkingDays) && override.totalWorkingDays > 0 ? round2(override.totalWorkingDays) : daysInMonth;
  const joinMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((joiningDate || "").trim());
  const [mYear, mNum] = monthStr.split("-").map(Number);
  if (joinMatch) {
    const jYear = Number(joinMatch[1]);
    const jMonth = Number(joinMatch[2]);
    const jDay = Number(joinMatch[3]);
    if (jYear > mYear || jYear === mYear && jMonth > mNum) {
      return {
        totalWorkingDays,
        actualPayableDays: 0,
        lossOfPayDays: 0,
        daysPayable: 0
      };
    }
  }
  let preJoinDays = 0;
  if (joinMatch) {
    const jYear = Number(joinMatch[1]);
    const jMonth = Number(joinMatch[2]);
    const jDay = Number(joinMatch[3]);
    if (jYear === mYear && jMonth === mNum && jDay > 1) {
      preJoinDays = Math.min(totalWorkingDays, jDay - 1);
    }
  }
  let autoLopDays = 0;
  const approvedPaidLeaveDates = /* @__PURE__ */ new Set();
  for (const lv of leaves) {
    if (lv.status !== "APPROVED") continue;
    const start = /* @__PURE__ */ new Date(`${lv.startDate}T00:00:00`);
    const end = /* @__PURE__ */ new Date(`${lv.endDate}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;
    const cur = new Date(start);
    while (cur <= end) {
      const y = cur.getFullYear();
      const m = cur.getMonth() + 1;
      if (y === mYear && m === mNum) {
        const iso = `${y}-${String(m).padStart(2, "0")}-${String(
          cur.getDate()
        ).padStart(2, "0")}`;
        if (lv.leaveType === "UNPAID") {
          autoLopDays += lv.isHalfDay && lv.startDate === lv.endDate ? 0.5 : 1;
        } else {
          approvedPaidLeaveDates.add(iso);
        }
      }
      cur.setDate(cur.getDate() + 1);
    }
  }
  for (const att of attendance) {
    if (att.date.startsWith(`${monthStr}-`) && att.status === "ABSENT" && !approvedPaidLeaveDates.has(att.date)) {
      autoLopDays += 1;
    }
  }
  const lossOfPayDays = override?.lopDays !== void 0 && Number.isFinite(override.lopDays) ? Math.max(0, round2(override.lopDays)) : round2(autoLopDays);
  const actualPayableDays = Math.max(
    0,
    round2(totalWorkingDays - preJoinDays - lossOfPayDays)
  );
  const daysPayable = round2(actualPayableDays);
  return {
    totalWorkingDays,
    actualPayableDays,
    lossOfPayDays,
    daysPayable
  };
}
function computePayrollAndTaxStatement(params) {
  const { employee, slipMonth, attendance = [], leaves = [] } = params;
  const sal = employee.salary;
  if (!sal) return null;
  const tp = defaultTaxProfile(sal);
  const fyInfo = getFinancialYearInfo(slipMonth);
  const empAttendance = attendance.filter((a) => a.employeeId === employee.id);
  const empLeaves = leaves.filter((l) => l.employeeId === employee.id);
  const baseMonthly = fyInfo.months.map((m) => {
    const dayStats = computeMonthUnpaidAndAbsentDays(
      m.monthStr,
      employee.joiningDate,
      m.daysInMonth,
      empAttendance,
      empLeaves,
      tp.monthlyAttendanceOverrides[m.monthStr]
    );
    const payRatio = dayStats.totalWorkingDays > 0 ? dayStats.actualPayableDays / dayStats.totalWorkingDays : 0;
    const isActive = dayStats.actualPayableDays > 0;
    const basic = round2(sal.basic * payRatio);
    const hra = round2(sal.hra * payRatio);
    const medicalAllowance = round2((sal.medicalAllowance ?? 0) * payRatio);
    const conveyance = round2(sal.conveyance * payRatio);
    const specialAllowance = round2(sal.specialAllowance * payRatio);
    const overtimeAllowance = round2(
      isActive ? sal.overtimeAllowance ?? 0 : 0
    );
    const internetAllowance = round2((sal.internetAllowance ?? 0) * payRatio);
    const totalEarningsA = round2(
      basic + hra + medicalAllowance + conveyance + specialAllowance + overtimeAllowance + internetAllowance
    );
    const pfEmployee = round2(sal.pfDeduction * payRatio);
    const totalContributionsB = pfEmployee;
    const professionalTax = round2(isActive ? sal.professionalTax : 0);
    const medicalInsurance = round2(
      isActive ? sal.medicalInsuranceDeduction ?? 0 : 0
    );
    const otherDeductions = round2(isActive ? sal.otherDeduction ?? 0 : 0);
    return {
      ...m,
      ...dayStats,
      isActive,
      basic,
      hra,
      medicalAllowance,
      conveyance,
      specialAllowance,
      overtimeAllowance,
      internetAllowance,
      totalEarningsA,
      pfEmployee,
      totalContributionsB,
      professionalTax,
      medicalInsurance,
      otherDeductions
    };
  });
  const sec17_1_salary = round2(
    baseMonthly.reduce((sum, m) => sum + m.totalEarningsA, 0) + tp.annualBonusOrArrears
  );
  const sec17_2_perquisites = round2(tp.perquisites17_2);
  const sec17_3_profitsInLieu = round2(tp.profitsInLieu17_3);
  const grossSalaryCurrent1_d = round2(
    sec17_1_salary + sec17_2_perquisites + sec17_3_profitsInLieu
  );
  const otherEmployerSalary1_e = round2(tp.otherEmployerSalary1_e);
  const isOld = tp.taxRegime === "OLD";
  const sec10_5_lta = isOld ? round2(tp.sec10_5_lta) : 0;
  const sec10_10_gratuity = round2(tp.sec10_10_gratuity);
  const sec10_10A_pension = round2(tp.sec10_10A_pension);
  const sec10_10AA_leaveEncashment = round2(tp.sec10_10AA_leaveEncashment);
  const sec10_13A_hra = isOld ? round2(tp.sec10_13A_hra) : 0;
  const sec10_otherEntered = round2(tp.sec10_other);
  const sec10_otherTotal = sec10_otherEntered;
  const sec10_totalExemption2_h = Math.min(
    grossSalaryCurrent1_d,
    round2(
      sec10_5_lta + sec10_10_gratuity + sec10_10A_pension + sec10_10AA_leaveEncashment + sec10_13A_hra + sec10_otherTotal
    )
  );
  const totalSalaryFromCurrentEmployer3 = Math.max(
    0,
    round2(grossSalaryCurrent1_d - sec10_totalExemption2_h)
  );
  const combinedGrossSalaryForStdDed = round2(
    totalSalaryFromCurrentEmployer3 + otherEmployerSalary1_e
  );
  const standardDeductionLimit = isOld ? 5e4 : 75e3;
  const sec19_standardDeduction4_a = Math.min(
    combinedGrossSalaryForStdDed,
    standardDeductionLimit
  );
  const sec19_entertainmentAllowance4_b = isOld ? round2(tp.sec19_entertainmentAllowance) : 0;
  const annualPtTotal = round2(
    baseMonthly.reduce((sum, m) => sum + m.professionalTax, 0)
  );
  const sec19_taxOnEmployment4_c = isOld ? round2(
    tp.sec19_professionalTax !== null ? tp.sec19_professionalTax : annualPtTotal
  ) : 0;
  const totalDeductionsSec19_5 = Math.min(
    combinedGrossSalaryForStdDed,
    round2(
      sec19_standardDeduction4_a + sec19_entertainmentAllowance4_b + sec19_taxOnEmployment4_c
    )
  );
  const incomeChargeableUnderSalaries6 = Math.max(
    0,
    round2(combinedGrossSalaryForStdDed - totalDeductionsSec19_5)
  );
  const rawHouseProp = round2(tp.otherIncomeHouseProperty7_a);
  const otherIncomeHouseProperty7_a = isOld ? Math.max(-2e5, rawHouseProp) : Math.max(0, rawHouseProp);
  const otherIncomeOtherSources7_b = round2(tp.otherIncomeOtherSources7_b);
  const totalOtherIncome8 = round2(
    otherIncomeHouseProperty7_a + otherIncomeOtherSources7_b
  );
  const grossTotalIncome9 = Math.max(
    0,
    round2(incomeChargeableUnderSalaries6 + totalOtherIncome8)
  );
  const g123a = round2(tp.chap6A_123_licPfPpf);
  const g123b = round2(tp.chap6A_123_pensionFund);
  const g124c = round2(tp.chap6A_124_npsTaxpayer);
  const g124e = round2(tp.chap6A_124_npsNotified1B);
  const g124f = round2(tp.chap6A_124_npsEmployer);
  const g126g = round2(tp.chap6A_126_healthInsurance);
  const g129h = round2(tp.chap6A_129_higherEduLoan);
  const g133i = round2(tp.chap6A_133_donationsGross);
  const q133i = round2(
    tp.chap6A_133_donationsQualifying > 0 ? tp.chap6A_133_donationsQualifying : g133i
  );
  const d133iRaw = round2(
    tp.chap6A_133_donationsDeductible > 0 ? tp.chap6A_133_donationsDeductible : q133i
  );
  const g153j = round2(tp.chap6A_153_savingsInterest);
  const gOtherK = round2(tp.chap6A_otherProvision);
  let d123a = 0;
  let d123b = 0;
  let d124c = 0;
  if (isOld) {
    let rem150k = 15e4;
    d123a = Math.min(g123a, rem150k);
    rem150k = Math.max(0, rem150k - d123a);
    d123b = Math.min(g123b, rem150k);
    rem150k = Math.max(0, rem150k - d123b);
    d124c = Math.min(g124c, rem150k);
  }
  const d123_124Total = round2(d123a + d123b + d124c);
  const g123_124Total = round2(g123a + g123b + g124c);
  const d124e = isOld ? Math.min(5e4, g124e) : 0;
  const basicAnnual = round2(
    baseMonthly.reduce((sum, m) => sum + m.basic, 0)
  );
  const npsEmployerCap = round2(basicAnnual * (isOld ? 0.1 : 0.14));
  const d124f = npsEmployerCap > 0 ? Math.min(g124f, npsEmployerCap) : g124f;
  const d126g = isOld ? Math.min(1e5, g126g) : 0;
  const d129h = isOld ? g129h : 0;
  const d133i = isOld ? d133iRaw : 0;
  const savingsCap = tp.seniority === "SENIOR" || tp.seniority === "SUPER_SENIOR" ? 5e4 : 1e4;
  const d153j = isOld ? Math.min(savingsCap, g153j) : 0;
  const dOtherK = isOld ? gOtherK : 0;
  const aggregateChap6A_11 = Math.min(
    grossTotalIncome9,
    round2(
      d123_124Total + d124e + d124f + d126g + d129h + d133i + d153j + dOtherK
    )
  );
  const totalTaxableIncome12 = Math.max(
    0,
    round2(grossTotalIncome9 - aggregateChap6A_11)
  );
  const roundedTaxableIncome = Math.round(totalTaxableIncome12 / 10) * 10;
  const slabResult = isOld ? calculateOldRegimeSlabTax(roundedTaxableIncome, tp.seniority) : calculateNewRegimeSlabTax(roundedTaxableIncome);
  const taxOnTotalIncome13 = slabResult.total;
  let rebateSec87A_14 = 0;
  if (isOld) {
    if (roundedTaxableIncome <= 5e5) {
      rebateSec87A_14 = Math.min(taxOnTotalIncome13, 12500);
    }
  } else {
    if (roundedTaxableIncome <= 12e5) {
      rebateSec87A_14 = Math.min(taxOnTotalIncome13, 6e4);
    } else {
      const excessOver12L = roundedTaxableIncome - 12e5;
      if (taxOnTotalIncome13 > excessOver12L) {
        rebateSec87A_14 = Math.round(taxOnTotalIncome13 - excessOver12L);
      }
    }
  }
  const taxAfterRebate = Math.max(0, taxOnTotalIncome13 - rebateSec87A_14);
  const surcharge15 = calculateSurchargeWithMarginalRelief(
    roundedTaxableIncome,
    taxAfterRebate,
    tp.taxRegime,
    tp.seniority
  );
  const healthAndEducationCess16 = Math.round(
    (taxAfterRebate + surcharge15) * 0.04
  );
  const taxPayable17 = Math.max(
    0,
    Math.round(taxOnTotalIncome13 + surcharge15 + healthAndEducationCess16 - rebateSec87A_14)
  );
  const reliefSec89_18 = Math.min(taxPayable17, round2(tp.reliefSec89));
  const netTaxPayable19 = Math.max(0, round2(taxPayable17 - reliefSec89_18));
  const activeMonths = baseMonthly.filter((m) => m.isActive);
  const overriddenActiveSum = activeMonths.reduce((sum, m) => {
    const ov = tp.monthlyTdsOverrides[m.monthStr];
    return ov !== void 0 && Number.isFinite(ov) ? sum + Math.max(0, ov) : sum;
  }, 0);
  const unoverriddenActiveMonths = activeMonths.filter(
    (m) => tp.monthlyTdsOverrides[m.monthStr] === void 0
  );
  const remainingTaxForSchedule = Math.max(
    0,
    round2(netTaxPayable19 - tp.otherEmployerTdsPaid - overriddenActiveSum)
  );
  const autoMonthlyTdsMap = /* @__PURE__ */ new Map();
  if (tp.tdsMode === "AUTO" && unoverriddenActiveMonths.length > 0) {
    const baseEach = Math.floor(
      remainingTaxForSchedule / unoverriddenActiveMonths.length
    );
    let distributed = 0;
    unoverriddenActiveMonths.forEach((m, idx) => {
      if (idx === unoverriddenActiveMonths.length - 1) {
        autoMonthlyTdsMap.set(
          m.monthStr,
          Math.max(0, Math.round(remainingTaxForSchedule - distributed))
        );
      } else {
        autoMonthlyTdsMap.set(m.monthStr, baseEach);
        distributed += baseEach;
      }
    });
  }
  const monthlyTaxSchedule = baseMonthly.map((m) => {
    const hasOverride = tp.monthlyTdsOverrides[m.monthStr] !== void 0 && Number.isFinite(tp.monthlyTdsOverrides[m.monthStr]);
    let tdsAmount = 0;
    if (m.isActive) {
      if (hasOverride) {
        tdsAmount = Math.max(0, round2(tp.monthlyTdsOverrides[m.monthStr]));
      } else if (tp.tdsMode === "MANUAL") {
        tdsAmount = Math.max(0, round2(sal.tds));
      } else {
        tdsAmount = autoMonthlyTdsMap.get(m.monthStr) ?? 0;
      }
    }
    const isPaidTillSelectedMonth = m.monthStr <= slipMonth;
    return {
      monthStr: m.monthStr,
      label: m.shortLabel,
      tdsAmount,
      isPaidTillSelectedMonth,
      isManualOverride: hasOverride || tp.tdsMode === "MANUAL" && m.isActive
    };
  });
  const taxPaidTillNow20 = round2(
    tp.otherEmployerTdsPaid + monthlyTaxSchedule.filter((x) => x.isPaidTillSelectedMonth).reduce((sum, x) => sum + x.tdsAmount, 0)
  );
  const remainingTaxToBePaid21 = Math.max(
    0,
    round2(netTaxPayable19 - taxPaidTillNow20)
  );
  const fullMonthly = baseMonthly.map((m, i) => {
    const tds = monthlyTaxSchedule[i].tdsAmount;
    const totalTaxesAndDeductionsC = round2(
      tds + m.professionalTax + m.medicalInsurance + m.otherDeductions
    );
    const exactNetPayable = round2(
      m.totalEarningsA - m.totalContributionsB - totalTaxesAndDeductionsC
    );
    const netSalaryPayable = Math.max(0, Math.round(exactNetPayable));
    const roundOff = round2(netSalaryPayable - exactNetPayable);
    return {
      monthStr: m.monthStr,
      label: m.label,
      totalWorkingDays: m.totalWorkingDays,
      actualPayableDays: m.actualPayableDays,
      lossOfPayDays: m.lossOfPayDays,
      daysPayable: m.daysPayable,
      basic: m.basic,
      hra: m.hra,
      medicalAllowance: m.medicalAllowance,
      conveyance: m.conveyance,
      specialAllowance: m.specialAllowance,
      overtimeAllowance: m.overtimeAllowance,
      internetAllowance: m.internetAllowance,
      totalEarningsA: m.totalEarningsA,
      pfEmployee: m.pfEmployee,
      totalContributionsB: m.totalContributionsB,
      tds,
      professionalTax: m.professionalTax,
      medicalInsurance: m.medicalInsurance,
      otherDeductions: m.otherDeductions,
      otherDeductionNote: sal.otherDeductionNote || "",
      totalTaxesAndDeductionsC,
      exactNetPayable,
      netSalaryPayable,
      roundOff,
      netSalaryInWords: numberToIndianWords(netSalaryPayable, sal.currency)
    };
  });
  const selectedIdx = fullMonthly.findIndex((m) => m.monthStr === slipMonth);
  const payslip = selectedIdx >= 0 ? fullMonthly[selectedIdx] : fullMonthly[fullMonthly.length - 1];
  const ytdMonths = fullMonthly.filter((m) => m.monthStr <= payslip.monthStr);
  const sumField = (fn) => round2(ytdMonths.reduce((acc, m) => acc + fn(m), 0));
  const ytd = {
    basic: sumField((m) => m.basic),
    hra: sumField((m) => m.hra),
    medicalAllowance: sumField((m) => m.medicalAllowance),
    conveyance: sumField((m) => m.conveyance),
    specialAllowance: sumField((m) => m.specialAllowance),
    overtimeAllowance: sumField((m) => m.overtimeAllowance),
    internetAllowance: sumField((m) => m.internetAllowance),
    totalEarningsA: sumField((m) => m.totalEarningsA),
    pfEmployee: sumField((m) => m.pfEmployee),
    totalContributionsB: sumField((m) => m.totalContributionsB),
    tds: sumField((m) => m.tds),
    professionalTax: sumField((m) => m.professionalTax),
    medicalInsurance: sumField((m) => m.medicalInsurance),
    otherDeductions: sumField((m) => m.otherDeductions),
    totalTaxesAndDeductionsC: sumField((m) => m.totalTaxesAndDeductionsC),
    netSalaryPayable: sumField((m) => m.netSalaryPayable)
  };
  const suggestedMonthlyTds = activeMonths.length > 0 ? Math.round(netTaxPayable19 / activeMonths.length) : 0;
  const [yNum, mNum] = slipMonth.split("-").map(Number);
  const monthLabel = yNum && mNum ? new Date(yNum, mNum - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric"
  }) : slipMonth;
  return {
    slipMonth,
    monthLabel,
    currency: sal.currency || "INR",
    payslip,
    ytd,
    taxComputation: {
      fyLabel: fyInfo.fyLabel,
      fyStartYear: fyInfo.fyStartYear,
      fyEndYear: fyInfo.fyEndYear,
      regime: tp.taxRegime,
      seniority: tp.seniority,
      tdsMode: tp.tdsMode,
      sec17_1_salary,
      sec17_2_perquisites,
      sec17_3_profitsInLieu,
      grossSalaryCurrent1_d,
      otherEmployerSalary1_e,
      sec10_5_lta,
      sec10_10_gratuity,
      sec10_10A_pension,
      sec10_10AA_leaveEncashment,
      sec10_13A_hra,
      sec10_otherEntered,
      sec10_otherTotal,
      sec10_totalExemption2_h,
      totalSalaryFromCurrentEmployer3,
      sec19_standardDeduction4_a,
      sec19_entertainmentAllowance4_b,
      sec19_taxOnEmployment4_c,
      totalDeductionsSec19_5,
      incomeChargeableUnderSalaries6,
      otherIncomeHouseProperty7_a,
      otherIncomeOtherSources7_b,
      totalOtherIncome8,
      grossTotalIncome9,
      chap6A: {
        s123_licPfPpf: { gross: g123a, deductible: d123a },
        s123_pensionFund: { gross: g123b, deductible: d123b },
        s124_npsTaxpayer: { gross: g124c, deductible: d124c },
        s123_124_total: { gross: g123_124Total, deductible: d123_124Total },
        s124_npsNotified1B: { gross: g124e, deductible: d124e },
        s124_npsEmployer: { gross: g124f, deductible: d124f },
        s126_healthInsurance: { gross: g126g, deductible: d126g },
        s129_higherEduLoan: { gross: g129h, deductible: d129h },
        s133_donations: {
          gross: g133i,
          qualifying: isOld ? q133i : 0,
          deductible: d133i
        },
        s153_savingsInterest: { gross: g153j, deductible: d153j },
        otherProvision: { gross: gOtherK, deductible: dOtherK },
        otherTotal: {
          gross: gOtherK,
          qualifying: isOld ? gOtherK : 0,
          deductible: dOtherK
        }
      },
      aggregateChap6A_11,
      totalTaxableIncome12,
      roundedTaxableIncome,
      taxOnTotalIncome13,
      rebateSec87A_14,
      surcharge15,
      healthAndEducationCess16,
      taxPayable17,
      reliefSec89_18,
      netTaxPayable19,
      taxPaidTillNow20,
      remainingTaxToBePaid21,
      otherEmployerTdsPaid: tp.otherEmployerTdsPaid,
      monthlyTaxSchedule,
      slabBreakdown: slabResult.breakdown,
      suggestedMonthlyTds
    },
    effectiveTaxProfile: tp
  };
}

// server/app.ts
var PORT = Number(process.env.PORT) || 3e3;
var TOKEN_TTL_MS = 12 * 60 * 60 * 1e3;
function validateNewPassword(raw) {
  if (typeof raw !== "string") {
    return "Password is required.";
  }
  const pwd = raw.trim();
  if (pwd.length < 8 || pwd.length > 128) {
    return "Password must be between 8 and 128 characters.";
  }
  if (!/[A-Za-z]/.test(pwd) || !/[0-9]/.test(pwd)) {
    return "Password must include at least one letter and one number.";
  }
  return null;
}
function isValidLatLng(lat, lng) {
  return typeof lat === "number" && Number.isFinite(lat) && lat >= -90 && lat <= 90 && typeof lng === "number" && Number.isFinite(lng) && lng >= -180 && lng <= 180;
}
function resolveSafePortalUrl(req) {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {
    }
  }
  const forwardedHost = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || req.get("host") || `localhost:${PORT}`;
  const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(host) ? host : `localhost:${PORT}`;
  const proto = req.protocol === "https" ? "https" : "http";
  return `${proto}://${safeHost}`;
}
function parseGender(val) {
  if (val === "MALE" || val === "FEMALE" || val === "OTHER" || val === "PREFER_NOT_TO_SAY") {
    return val;
  }
  return void 0;
}
function genderPlaceholderAvatar(gender) {
  if (gender === "FEMALE") return "emoji:FEMALE";
  if (gender === "MALE") return "emoji:MALE";
  return "emoji:OTHER";
}
function sanitizeAvatarUrl(raw, gender) {
  if (raw === void 0 || raw === null) {
    return { ok: true, value: genderPlaceholderAvatar(gender) };
  }
  if (typeof raw !== "string") {
    return { ok: false, error: "Invalid profile picture value." };
  }
  const val = raw.trim();
  if (!val || val === "emoji:AUTO") {
    return { ok: true, value: genderPlaceholderAvatar(gender) };
  }
  if (val === "emoji:MALE" || val === "emoji:FEMALE" || val === "emoji:OTHER") {
    return { ok: true, value: genderPlaceholderAvatar(gender) || val };
  }
  if ((val.startsWith("/src/assets/") || val.startsWith("/assets/")) && !val.includes("..") && val.length <= 300) {
    return { ok: true, value: val };
  }
  if (val.length <= 500) {
    try {
      const parsed = new URL(val);
      const isLocalHttp = parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
      if (parsed.protocol === "https:" || isLocalHttp) {
        return { ok: true, value: parsed.toString() };
      }
    } catch {
    }
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val) && val.length <= 4e5) {
    return { ok: true, value: val };
  }
  return {
    ok: false,
    error: "Profile picture must be a PNG, JPEG, WEBP, GIF image (max 300 KB) or an HTTPS image URL."
  };
}
function signToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = crypto3.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}
function verifyToken(token) {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto3.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf-8");
  const expBuf = Buffer.from(expectedSig, "utf-8");
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto3.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf-8")
    );
    if (!parsed.uid || !parsed.cid || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
function resolveAuthenticatedContext(req) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;
  const db = findCompanyExact(payload.cid);
  if (!db) return null;
  const user = db.employees.find((e) => e.id === payload.uid && e.status === "ACTIVE");
  if (!user) return null;
  if (payload.role !== user.role) return null;
  if ((payload.tv ?? 1) !== (user.tokenVersion ?? 1)) return null;
  return { user, db };
}
function requireAuth(req, res, next) {
  const ctx = resolveAuthenticatedContext(req);
  if (!ctx) {
    res.status(401).json({ error: "Authentication required or session expired." });
    return;
  }
  req.currentUser = ctx.user;
  req.company = ctx.db;
  next();
}
function hideNonAdminRoutes(req, res, next) {
  const ctx = resolveAuthenticatedContext(req);
  if (!ctx || ctx.user.role !== "ADMIN") {
    res.status(404).json({ error: "Not found." });
    return;
  }
  req.currentUser = ctx.user;
  req.company = ctx.db;
  next();
}
function requireAdmin(req, res, next) {
  if (!req.currentUser || req.currentUser.role !== "ADMIN") {
    res.status(404).json({ error: "Not found." });
    return;
  }
  next();
}
function requireHrOrAdmin(req, res, next) {
  if (!req.currentUser || req.currentUser.role !== "ADMIN" && req.currentUser.role !== "HR") {
    res.status(403).json({ error: "HR or Administrator privileges required." });
    return;
  }
  next();
}
function sanitizeTaxProfile(raw, existing) {
  const src = raw && typeof raw === "object" ? raw : {};
  const prev = existing || {};
  const nonNeg = (val, fallback = 0) => {
    if (val === void 0) return fallback;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fallback;
  };
  const signedNum = (val, fallback = 0) => {
    if (val === void 0) return fallback;
    const n = Number(val);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : fallback;
  };
  let monthlyTdsOverrides = {
    ...prev.monthlyTdsOverrides || {}
  };
  if (src.monthlyTdsOverrides && typeof src.monthlyTdsOverrides === "object") {
    const nextOverrides = {};
    for (const [k, v] of Object.entries(
      src.monthlyTdsOverrides
    )) {
      if (/^\d{4}-\d{2}$/.test(k) && v !== null && v !== void 0 && v !== "") {
        const num = Number(v);
        if (Number.isFinite(num) && num >= 0) {
          nextOverrides[k] = Math.round(num * 100) / 100;
        }
      }
    }
    monthlyTdsOverrides = nextOverrides;
  }
  let monthlyAttendanceOverrides = {
    ...prev.monthlyAttendanceOverrides || {}
  };
  if (src.monthlyAttendanceOverrides && typeof src.monthlyAttendanceOverrides === "object") {
    const nextAtt = {};
    for (const [k, v] of Object.entries(
      src.monthlyAttendanceOverrides
    )) {
      if (/^\d{4}-\d{2}$/.test(k) && v && typeof v === "object") {
        const obj = v;
        const item = {};
        if (obj.totalWorkingDays !== void 0 && obj.totalWorkingDays !== "") {
          const twd = Number(obj.totalWorkingDays);
          if (Number.isFinite(twd) && twd >= 0 && twd <= 31) {
            item.totalWorkingDays = Math.round(twd * 100) / 100;
          }
        }
        if (obj.lopDays !== void 0 && obj.lopDays !== "") {
          const lop = Number(obj.lopDays);
          if (Number.isFinite(lop) && lop >= 0 && lop <= 31) {
            item.lopDays = Math.round(lop * 100) / 100;
          }
        }
        if (item.totalWorkingDays !== void 0 || item.lopDays !== void 0) {
          nextAtt[k] = item;
        }
      }
    }
    monthlyAttendanceOverrides = nextAtt;
  }
  return {
    taxRegime: src.taxRegime === "OLD" || src.taxRegime === "NEW" ? src.taxRegime : prev.taxRegime ?? "NEW",
    seniority: src.seniority === "GENERAL" || src.seniority === "SENIOR" || src.seniority === "SUPER_SENIOR" ? src.seniority : prev.seniority ?? "GENERAL",
    tdsMode: src.tdsMode === "MANUAL" || src.tdsMode === "AUTO" ? src.tdsMode : prev.tdsMode ?? "AUTO",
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
    sec19_professionalTax: src.sec19_professionalTax === null ? null : src.sec19_professionalTax === void 0 ? prev.sec19_professionalTax ?? null : nonNeg(src.sec19_professionalTax, 0),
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
    monthlyAttendanceOverrides
  };
}
function computeLeaveBalance(db, employeeId) {
  const emp = db.employees.find((e) => e.id === employeeId);
  const dept = emp ? db.departments.find((d) => d.name === emp.department) : void 0;
  const effectiveLevel = emp?.level?.trim() || dept?.level?.trim() || "";
  const levelPolicy = effectiveLevel ? db.levelLeavePolicies.find(
    (p) => p.level.trim().toLowerCase() === effectiveLevel.toLowerCase()
  ) : void 0;
  const baseCasual = emp?.leaveOverride ? emp.leaveOverride.casualTotal : levelPolicy?.casualTotal ?? 12;
  const baseSick = emp?.leaveOverride ? emp.leaveOverride.sickTotal : levelPolicy?.sickTotal ?? 8;
  const baseEarned = emp?.leaveOverride ? emp.leaveOverride.earnedTotal : levelPolicy?.earnedTotal ?? 15;
  const approvedLeaves = db.leaveRequests.filter(
    (l) => l.employeeId === employeeId && l.status === "APPROVED"
  );
  const sumDays = (type) => approvedLeaves.filter((l) => l.leaveType === type).reduce((acc, l) => acc + l.days, 0);
  const now = /* @__PURE__ */ new Date();
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const wfhUsedThisMonth = db.attendance.filter(
    (a) => a.employeeId === employeeId && a.date.startsWith(monthPrefix) && (a.status === "WFH" || a.isWfh)
  ).length;
  return {
    casualTotal: baseCasual,
    casualUsed: sumDays("CASUAL"),
    sickTotal: baseSick,
    sickUsed: sumDays("SICK"),
    earnedTotal: baseEarned,
    earnedUsed: sumDays("EARNED"),
    wfhUsedThisMonth,
    appliedLevel: emp?.leaveOverride ? effectiveLevel ? `${effectiveLevel} (Custom)` : "Custom" : levelPolicy?.level || effectiveLevel || void 0
  };
}
function daysBetweenInclusive(startStr, endStr) {
  const start = /* @__PURE__ */ new Date(`${startStr}T00:00:00`);
  const end = /* @__PURE__ */ new Date(`${endStr}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  const diff = Math.round((end.getTime() - start.getTime()) / 864e5) + 1;
  return diff > 0 ? diff : 0;
}
function createApiApp() {
  const app2 = express();
  app2.disable("x-powered-by");
  app2.set("trust proxy", 1);
  app2.use((req, res, next) => {
    let rawPath = req.path || "/";
    try {
      rawPath = decodeURIComponent(rawPath);
    } catch {
      res.status(400).end();
      return;
    }
    const cleanPath = rawPath.toLowerCase();
    const isViteDevModule = process.env.NODE_ENV !== "production" && (cleanPath.startsWith("/node_modules/.vite/") || cleanPath.startsWith("/node_modules/vite/dist/client/")) && !cleanPath.includes("..") && !cleanPath.endsWith(".json");
    if (isViteDevModule) {
      next();
      return;
    }
    const blockedPrefixes = [
      "/data",
      "/server",
      "/.env",
      "/.git",
      "/.aistudio",
      "/node_modules"
    ];
    const blockedExact = /* @__PURE__ */ new Set([
      "/server.ts",
      "/package.json",
      "/package-lock.json",
      "/bun.lock",
      "/tsconfig.json",
      "/vite.config.ts",
      "/vercel.json",
      "/metadata.json",
      "/readme.md"
    ]);
    const hasDotSegment = cleanPath.split("/").some((seg) => seg.startsWith(".") && seg !== ".well-known");
    if (hasDotSegment || blockedExact.has(cleanPath) || blockedPrefixes.some((p) => cleanPath === p || cleanPath.startsWith(`${p}/`))) {
      res.status(404).end();
      return;
    }
    next();
  });
  app2.use(
    helmet({
      xFrameOptions: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: false,
      crossOriginResourcePolicy: false,
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: process.env.NODE_ENV === "production" ? ["'self'"] : ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
          imgSrc: ["'self'", "data:", "https:", "http://localhost:*", "http://127.0.0.1:*"],
          connectSrc: process.env.NODE_ENV === "production" ? ["'self'"] : ["'self'", "ws:", "wss:"],
          workerSrc: ["'self'", "blob:"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'self'", "https:"],
          upgradeInsecureRequests: process.env.NODE_ENV === "production" ? [] : null
        }
      }
    })
  );
  app2.use((_req, res, next) => {
    res.setHeader(
      "Permissions-Policy",
      "geolocation=(self), camera=(), microphone=(), payment=(), usb=()"
    );
    next();
  });
  app2.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    const origin = req.headers.origin;
    if (!origin) {
      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
      next();
      return;
    }
    const allowedOrigins = /* @__PURE__ */ new Set([
      `http://localhost:${PORT}`,
      `http://127.0.0.1:${PORT}`
    ]);
    if (process.env.APP_URL?.trim()) {
      try {
        allowedOrigins.add(new URL(process.env.APP_URL.trim()).origin);
      } catch {
      }
    }
    for (const vercelHost of [
      process.env.VERCEL_URL,
      process.env.VERCEL_BRANCH_URL,
      process.env.VERCEL_PROJECT_PRODUCTION_URL
    ]) {
      const cleanHost = vercelHost?.trim();
      if (cleanHost) {
        allowedOrigins.add(`https://${cleanHost}`);
      }
    }
    const reqHost = req.get("x-forwarded-host")?.split(",")[0]?.trim() || req.get("host");
    if (reqHost) {
      allowedOrigins.add(`https://${reqHost}`);
      allowedOrigins.add(`http://${reqHost}`);
    }
    if (!allowedOrigins.has(origin)) {
      res.status(403).json({ error: "Cross-origin request blocked." });
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  const apiLimiter = rateLimit({
    windowMs: 60 * 1e3,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many requests. Please slow down and try again." }
  });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1e3,
    limit: 15,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many sign-in attempts. Please try again in 15 minutes." }
  });
  const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1e3,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Company registration rate limit reached. Please try again later." }
  });
  const verifyLimiter = rateLimit({
    windowMs: 10 * 60 * 1e3,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Verification limit reached. Please wait a few minutes." }
  });
  const adminSecretLimiter = rateLimit({
    windowMs: 10 * 60 * 1e3,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Rate limit exceeded for sensitive credential actions." }
  });
  const adminForgotLimiter = rateLimit({
    windowMs: 15 * 60 * 1e3,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: "Too many password reset requests. Please try again in 15 minutes."
    }
  });
  const sha256Hex = (value) => crypto3.createHash("sha256").update(value, "utf-8").digest("hex");
  const timingSafeHexEqual = (a, b) => {
    const bufA = Buffer.from(a, "hex");
    const bufB = Buffer.from(b, "hex");
    return bufA.length === bufB.length && crypto3.timingSafeEqual(bufA, bufB);
  };
  const hashAdminResetCode = (companyId, userId, code) => crypto3.createHmac("sha256", getSessionSecret()).update(`${companyId}:${userId}:${code}`).digest("hex");
  app2.use(express.json({ limit: "1mb" }));
  app2.use("/api", apiLimiter);
  app2.get("/api/health", async (_req, res) => {
    const health = await checkDatabaseHealth();
    res.status(health.ok ? 200 : 503).json(health);
  });
  app2.use("/api", async (_req, res, next) => {
    if (!isPostgresConfigured()) {
      next();
      return;
    }
    try {
      await syncStoreFromPostgres();
    } catch (err) {
      console.error("Database sync failed:", err);
      res.status(503).json({
        error: "Database is temporarily unavailable. Please verify DATABASE_URL and try again."
      });
      return;
    }
    runWithDbContext(() => {
      const ctx = getDbRequestContext();
      const origJson = res.json.bind(res);
      const origSend = res.send.bind(res);
      const origEnd = res.end.bind(res);
      const handleFlushError = (err) => {
        const pgErr = err;
        console.error("Database write failed:", pgErr?.code || err);
        if (res.headersSent) {
          origEnd();
          return;
        }
        if (pgErr?.code === "23505") {
          res.status(409);
          origJson({ error: "That company code is already registered." });
          return;
        }
        res.status(500);
        origJson({ error: "Could not save changes to the database. Please try again." });
      };
      res.json = ((body) => {
        if (ctx.dirtyCompanyIds.size > 0 && !ctx.flushed) {
          void flushDirtyCompanies(ctx).then(() => origJson(body)).catch(handleFlushError);
          return res;
        }
        return origJson(body);
      });
      res.send = ((body) => {
        if (ctx.dirtyCompanyIds.size > 0 && !ctx.flushed) {
          void flushDirtyCompanies(ctx).then(() => origSend(body)).catch(handleFlushError);
          return res;
        }
        return origSend(body);
      });
      res.end = ((...args) => {
        if (ctx.dirtyCompanyIds.size > 0 && !ctx.flushed) {
          void flushDirtyCompanies(ctx).then(() => origEnd(...args)).catch(handleFlushError);
          return res;
        }
        return origEnd(...args);
      });
      next();
    });
  });
  app2.use("/api/admin", hideNonAdminRoutes);
  app2.get("/api/auth/bootstrap-status", (_req, res) => {
    const store = getStore();
    const db = store.companies[0];
    const adminUser = db.employees.find((e) => e.employeeCode === "ADMIN-001");
    const hasEnvAdminPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
    const needsAdminSetup = !hasEnvAdminPasscode && (!adminUser || !adminUser.passwordHash);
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
        headquartersName: c.settings.headquartersName
      }))
    });
  });
  app2.post("/api/companies/register", registerLimiter, (req, res) => {
    const {
      companyCode,
      companyName,
      headquartersName,
      address,
      adminName,
      adminEmail,
      adminPassword,
      latitude,
      longitude
    } = req.body;
    if (!companyCode?.trim() || !/^[A-Za-z0-9_-]{2,16}$/.test(companyCode.trim())) {
      res.status(400).json({
        error: "Company code must be 2\u201316 letters or numbers (e.g. ACME, NOVA)."
      });
      return;
    }
    if (!companyName?.trim() || !adminName?.trim() || !adminEmail?.trim()) {
      res.status(400).json({
        error: "Company name, administrator name, and work email are required."
      });
      return;
    }
    if (!WORK_EMAIL_REGEX.test(adminEmail.trim())) {
      res.status(400).json({
        error: "Please enter a valid administrator work email address."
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
        error: `Company code ${companyCode.trim().toUpperCase()} is already registered.`
      });
      return;
    }
    const safeCoords = isValidLatLng(latitude, longitude) ? { latitude, longitude } : {};
    const workspace = createNewCompanyWorkspace({
      companyCode: companyCode.trim(),
      companyName: companyName.trim(),
      headquartersName: headquartersName?.trim() || `${companyName.trim()} HQ`,
      address: address?.trim() || "Corporate Headquarters",
      adminName: adminName.trim(),
      adminEmail: adminEmail.trim(),
      adminPassword: adminPassword.trim(),
      ...safeCoords
    });
    const adminUser = workspace.employees[0];
    const token = signToken({
      uid: adminUser.id,
      cid: workspace.id,
      role: adminUser.role,
      tv: adminUser.tokenVersion ?? 1,
      exp: Date.now() + TOKEN_TTL_MS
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
        headquartersName: c.settings.headquartersName
      }))
    });
  });
  app2.post("/api/auth/claim-admin", authLimiter, (req, res) => {
    const db = getDb();
    const hasEnvAdminPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
    const adminUser = db.employees.find((e) => e.employeeCode === "ADMIN-001");
    if (hasEnvAdminPasscode || adminUser && adminUser.passwordHash) {
      res.status(409).json({
        error: "Administrator credentials are already configured."
      });
      return;
    }
    const {
      password,
      companyName,
      headquartersName,
      latitude,
      longitude,
      applyToStarterRoster
    } = req.body;
    const pwdError = validateNewPassword(password);
    if (pwdError) {
      res.status(400).json({ error: pwdError });
      return;
    }
    if (!adminUser) {
      res.status(500).json({ error: "Default administrator profile missing." });
      return;
    }
    const trimmedPwd = password.trim();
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
    if (typeof companyName === "string" && companyName.trim().length > 1) {
      db.settings.companyName = companyName.trim().slice(0, 80);
    }
    if (typeof headquartersName === "string" && headquartersName.trim().length > 1) {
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
      exp: Date.now() + TOKEN_TTL_MS
    });
    res.json({
      token,
      user: toPrivateEmployee(db, adminUser, true),
      settings: db.settings
    });
  });
  app2.post("/api/auth/login", authLimiter, (req, res) => {
    const { companyCode, employeeCode, password } = req.body;
    if (typeof employeeCode !== "string" || typeof password !== "string" || !employeeCode.trim() || !password) {
      res.status(400).json({ error: "Employee ID and password are required." });
      return;
    }
    const db = companyCode?.trim() ? findCompanyExact(companyCode.trim()) : getDb();
    if (!db) {
      res.status(401).json({
        error: "Invalid company code, Employee ID, or password."
      });
      return;
    }
    const normalizedCode = employeeCode.trim().toUpperCase();
    const user = db.employees.find(
      (e) => e.employeeCode.toUpperCase() === normalizedCode
    );
    if (!user || user.status !== "ACTIVE") {
      res.status(401).json({ error: "Invalid company code, Employee ID, or password." });
      return;
    }
    let valid = false;
    const envAdminPass = process.env.ADMIN_PASSCODE?.trim();
    if (db.companyCode === "MYHR" && user.employeeCode === "ADMIN-001" && envAdminPass) {
      const a = Buffer.from(password, "utf-8");
      const b = Buffer.from(envAdminPass, "utf-8");
      valid = a.length === b.length && crypto3.timingSafeEqual(a, b);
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
        error: "Invalid company code, Employee ID, or password."
      });
      return;
    }
    const token = signToken({
      uid: user.id,
      cid: db.id,
      role: user.role,
      tv: user.tokenVersion ?? 1,
      exp: Date.now() + TOKEN_TTL_MS
    });
    res.json({
      token,
      user: toPrivateEmployee(db, user, true),
      settings: db.settings
    });
  });
  app2.post(
    "/api/auth/admin-forgot-password/request",
    adminForgotLimiter,
    async (req, res) => {
      if (!isSmtpConfigured()) {
        res.status(503).json({
          error: "Email delivery (SMTP) is not configured on this server yet. Please configure SMTP_HOST, SMTP_USER, and SMTP_PASS to send Admin password reset codes."
        });
        return;
      }
      const { companyCode, employeeCode, adminEmail } = req.body;
      if (typeof companyCode !== "string" || typeof employeeCode !== "string" || typeof adminEmail !== "string" || !companyCode.trim() || !employeeCode.trim() || !WORK_EMAIL_REGEX.test(adminEmail.trim())) {
        res.status(400).json({
          error: "Company code, Administrator ID, and a valid registered Admin email are required."
        });
        return;
      }
      const genericResponse = {
        ok: true,
        message: "If the details match an active Administrator account, a 6-digit verification code has been sent to the registered Admin email."
      };
      const db = findCompanyExact(companyCode.trim());
      if (!db) {
        res.json(genericResponse);
        return;
      }
      const normalizedCode = employeeCode.trim().toUpperCase();
      const user = db.employees.find(
        (e) => e.employeeCode.toUpperCase() === normalizedCode && e.status === "ACTIVE" && e.role === "ADMIN"
      );
      if (!user) {
        res.json(genericResponse);
        return;
      }
      const isEnvManagedAdmin = db.companyCode === "MYHR" && user.employeeCode === "ADMIN-001" && Boolean(process.env.ADMIN_PASSCODE?.trim());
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
      const resetCode = crypto3.randomInt(1e5, 1e6).toString();
      const key = `${db.id}:${user.id}`;
      await setAdminResetRecord(key, {
        codeHash: hashAdminResetCode(db.id, user.id, resetCode),
        expiresAt: Date.now() + 10 * 60 * 1e3,
        attempts: 0
      });
      const sent = await dispatchAdminPasswordResetCode({
        recipientEmail: user.email,
        fullName: user.fullName,
        companyName: db.settings.companyName,
        companyCode: db.companyCode,
        employeeCode: user.employeeCode,
        resetCode,
        portalUrl: resolveSafePortalUrl(req)
      });
      if (!sent) {
        await deleteAdminResetRecord(key);
        res.status(502).json({
          error: "Could not deliver verification email right now. Please verify server SMTP settings and try again."
        });
        return;
      }
      res.json(genericResponse);
    }
  );
  app2.post(
    "/api/auth/admin-forgot-password/confirm",
    adminForgotLimiter,
    async (req, res) => {
      const { companyCode, employeeCode, adminEmail, resetCode, newPassword } = req.body;
      if (typeof companyCode !== "string" || typeof employeeCode !== "string" || typeof adminEmail !== "string" || typeof resetCode !== "string" || !companyCode.trim() || !employeeCode.trim() || !WORK_EMAIL_REGEX.test(adminEmail.trim()) || !/^\d{6}$/.test(resetCode.trim())) {
        res.status(400).json({
          error: "Company code, Admin ID, registered email, and 6-digit verification code are required."
        });
        return;
      }
      const pwdError = validateNewPassword(newPassword);
      if (pwdError) {
        res.status(400).json({ error: pwdError });
        return;
      }
      const invalidError = "Invalid or expired verification code.";
      const db = findCompanyExact(companyCode.trim());
      if (!db) {
        res.status(400).json({ error: invalidError });
        return;
      }
      const normalizedCode = employeeCode.trim().toUpperCase();
      const idx = db.employees.findIndex(
        (e) => e.employeeCode.toUpperCase() === normalizedCode && e.status === "ACTIVE" && e.role === "ADMIN"
      );
      if (idx === -1) {
        res.status(400).json({ error: invalidError });
        return;
      }
      const user = db.employees[idx];
      const isEnvManagedAdmin = db.companyCode === "MYHR" && user.employeeCode === "ADMIN-001" && Boolean(process.env.ADMIN_PASSCODE?.trim());
      if (isEnvManagedAdmin) {
        res.status(400).json({
          error: "This Administrator account uses a server-side ADMIN_PASSCODE secret. Update it in server environment settings."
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
          error: "Too many invalid verification attempts. Please request a new reset code."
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
      const trimmedNewPwd = newPassword.trim();
      db.employees[idx].passwordHash = hashPassword(trimmedNewPwd);
      db.employees[idx].passwordVault = encryptPasswordVault(trimmedNewPwd);
      db.employees[idx].tokenVersion = (db.employees[idx].tokenVersion ?? 1) + 1;
      saveDb(db);
      res.json({
        ok: true,
        message: "Administrator password reset successfully. You can now sign in with your new password."
      });
    }
  );
  app2.post("/api/auth/logout", requireAuth, (req, res) => {
    const db = req.company;
    const idx = db.employees.findIndex((e) => e.id === req.currentUser.id);
    if (idx !== -1) {
      db.employees[idx].tokenVersion = (db.employees[idx].tokenVersion ?? 1) + 1;
      saveDb(db);
    }
    res.json({ ok: true });
  });
  app2.get("/api/me", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const todayStr = getLocalDateStr();
    const todayAttendance = db.attendance.find(
      (a) => a.employeeId === user.id && a.date === todayStr
    ) || null;
    const isWfhAllowedToday = isWfhAllowedForDate(db, user, todayStr);
    res.json({
      user: toPrivateEmployee(db, user, true),
      settings: db.settings,
      leaveBalance: computeLeaveBalance(db, user.id),
      todayAttendance,
      isWfhAllowedToday
    });
  });
  const handleUpdateSharedDetails = (req, res) => {
    const db = req.company;
    const currentUser = req.currentUser;
    const idx = db.employees.findIndex((e) => e.id === currentUser.id);
    if (idx === -1) {
      res.status(404).json({ error: "Employee record not found." });
      return;
    }
    const existing = db.employees[idx];
    const body = req.body;
    const lockedSet = new Set(existing.editedSharedFields || []);
    const nextTracked = new Set(lockedSet);
    if (typeof body.personalEmail === "string" && body.personalEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.personalEmail.trim())) {
      res.status(400).json({ error: "Please enter a valid personal email address." });
      return;
    }
    let nextBranch = existing.officeBranch;
    if (typeof body.officeBranch === "string" && body.officeBranch.trim()) {
      const candidateBranch = body.officeBranch.trim().slice(0, 100);
      const validBranch = db.branches.some(
        (b) => b.name.trim().toLowerCase() === candidateBranch.toLowerCase()
      );
      if (!validBranch) {
        res.status(400).json({ error: "Selected office branch does not exist." });
        return;
      }
      nextBranch = candidateBranch;
    }
    const nextGender = body.gender === "" ? void 0 : parseGender(body.gender) ?? existing.gender;
    let nextAvatarUrl = existing.avatarUrl;
    if (body.avatarUrl !== void 0) {
      const checked = sanitizeAvatarUrl(body.avatarUrl, nextGender);
      if (!checked.ok) {
        res.status(400).json({ error: checked.error });
        return;
      }
      nextAvatarUrl = checked.value;
    } else if (nextGender && (!existing.avatarUrl || existing.avatarUrl.startsWith("emoji:"))) {
      nextAvatarUrl = genderPlaceholderAvatar(nextGender);
    }
    const nextPersonalEmail = typeof body.personalEmail === "string" ? body.personalEmail.trim().slice(0, 120) : existing.personalEmail;
    const nextAddress = typeof body.address === "string" ? body.address.trim().slice(0, 200) : existing.address;
    const nextBloodGroup = typeof body.bloodGroup === "string" ? body.bloodGroup.trim().slice(0, 10) : existing.bloodGroup;
    const nextNationality = typeof body.nationality === "string" ? body.nationality.trim().slice(0, 60) : existing.nationality;
    const nextEmergencyName = typeof body.emergencyContactName === "string" ? body.emergencyContactName.trim().slice(0, 80) : existing.emergencyContactName;
    const nextEmergencyPhone = typeof body.emergencyContactPhone === "string" ? body.emergencyContactPhone.trim().slice(0, 30) : existing.emergencyContactPhone;
    const fieldChanges = [
      ["personalEmail", existing.personalEmail, nextPersonalEmail],
      ["officeBranch", existing.officeBranch, nextBranch],
      ["address", existing.address, nextAddress],
      ["bloodGroup", existing.bloodGroup, nextBloodGroup],
      ["gender", existing.gender, nextGender],
      ["nationality", existing.nationality, nextNationality],
      ["avatarUrl", existing.avatarUrl, nextAvatarUrl],
      ["emergencyContactName", existing.emergencyContactName, nextEmergencyName],
      ["emergencyContactPhone", existing.emergencyContactPhone, nextEmergencyPhone]
    ];
    for (const [key, prevVal, newVal] of fieldChanges) {
      if ((prevVal ?? "") !== (newVal ?? "")) {
        if (lockedSet.has(key)) {
          res.status(403).json({
            error: "This profile field is locked after your first update. Contact an Administrator to edit it."
          });
          return;
        }
        nextTracked.add(key);
      }
    }
    const updated = {
      ...existing,
      // Strictly locked fields: email, phone, panNumber, aadhaarNumber, salary.uanNumber
      email: existing.email,
      phone: existing.phone,
      panNumber: existing.panNumber,
      aadhaarNumber: existing.aadhaarNumber,
      salary: existing.salary,
      avatarUrl: nextAvatarUrl,
      ...nextGender ? { gender: nextGender } : { gender: void 0 },
      nationality: nextNationality,
      personalEmail: nextPersonalEmail,
      officeBranch: nextBranch,
      address: nextAddress,
      bloodGroup: nextBloodGroup,
      emergencyContactName: nextEmergencyName,
      emergencyContactPhone: nextEmergencyPhone,
      editedSharedFields: Array.from(nextTracked)
    };
    db.employees[idx] = updated;
    saveDb(db);
    res.json({ employee: toPrivateEmployee(db, updated, true) });
  };
  app2.put("/api/me/shared-details", requireAuth, handleUpdateSharedDetails);
  app2.post("/api/me/shared-details", requireAuth, handleUpdateSharedDetails);
  app2.patch("/api/me/shared-details", requireAuth, handleUpdateSharedDetails);
  app2.get("/api/dashboard", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const todayStr = getLocalDateStr();
    const publicTeam = db.employees.filter((e) => e.status === "ACTIVE").map((e) => toPublicEmployee(db, e));
    const counts = {
      totalActive: publicTeam.length,
      inOffice: publicTeam.filter((e) => e.todayStatus === "IN_OFFICE").length,
      wfh: publicTeam.filter((e) => e.todayStatus === "WFH").length,
      onLeave: publicTeam.filter((e) => e.todayStatus === "ON_LEAVE").length,
      notInYet: publicTeam.filter((e) => e.todayStatus === "NOT_IN_YET").length,
      checkedOut: publicTeam.filter((e) => e.todayStatus === "CHECKED_OUT").length
    };
    const canReview = user.role === "ADMIN" || user.role === "HR";
    const pendingLeavesCount = canReview ? db.leaveRequests.filter((l) => l.status === "PENDING").length : db.leaveRequests.filter(
      (l) => l.employeeId === user.id && l.status === "PENDING"
    ).length;
    const pendingWfhCount = canReview ? db.wfhRequests.filter((w) => w.status === "PENDING").length : db.wfhRequests.filter(
      (w) => w.employeeId === user.id && w.status === "PENDING"
    ).length;
    const pendingHelpdeskCount = canReview ? db.tickets.filter((t) => t.status !== "RESOLVED").length : db.tickets.filter(
      (t) => t.employeeId === user.id && t.status !== "RESOLVED"
    ).length;
    const pendingRecruitmentCount = canReview ? db.candidates.filter(
      (c) => c.stage !== "HIRED" && c.stage !== "REJECTED"
    ).length : 0;
    const upcomingHolidays = db.holidays.filter((h) => h.date >= todayStr).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
    res.json({
      counts,
      pendingLeavesCount,
      pendingWfhCount,
      pendingHelpdeskCount,
      pendingRecruitmentCount,
      announcements: db.announcements.slice(0, 6),
      upcomingHolidays,
      teamSnapshot: publicTeam
    });
  });
  app2.get("/api/employees", requireAuth, (req, res) => {
    const db = req.company;
    const list = db.employees.map((e) => toPublicEmployee(db, e));
    res.json({ employees: list });
  });
  app2.get("/api/employees/:id", requireAuth, (req, res) => {
    const db = req.company;
    const target = db.employees.find((e) => e.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: "Employee not found." });
      return;
    }
    const requester = req.currentUser;
    const canSeePrivate = requester.id === target.id || requester.role === "ADMIN";
    if (canSeePrivate) {
      res.json({ employee: toPrivateEmployee(db, target, true), isPrivateView: true });
      return;
    }
    res.json({ employee: toPublicEmployee(db, target), isPrivateView: false });
  });
  app2.get("/api/payroll/statement", requireAuth, (req, res) => {
    const db = req.company;
    const requester = req.currentUser;
    const requestedId = typeof req.query.employeeId === "string" && req.query.employeeId.trim() ? req.query.employeeId.trim() : requester.id;
    if (requestedId !== requester.id && requester.role !== "ADMIN" && requester.role !== "HR") {
      res.status(403).json({
        error: "Access denied. You may only view your own salary & tax statement."
      });
      return;
    }
    const target = db.employees.find((e) => e.id === requestedId);
    if (!target) {
      res.status(404).json({ error: "Employee not found." });
      return;
    }
    const now = /* @__PURE__ */ new Date();
    const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const slipMonth = typeof req.query.month === "string" && /^\d{4}-\d{2}$/.test(req.query.month.trim()) ? req.query.month.trim() : defaultMonth;
    const statement = computePayrollAndTaxStatement({
      employee: target,
      slipMonth,
      attendance: db.attendance,
      leaves: db.leaveRequests
    });
    if (!statement) {
      res.status(404).json({ error: "Payroll structure has not been assigned yet." });
      return;
    }
    res.json({
      employee: toPrivateEmployee(db, target, true),
      statement
    });
  });
  app2.put(
    "/api/admin/employees/:id/tax-profile",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.employees.findIndex((e) => e.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Employee not found." });
        return;
      }
      const existing = db.employees[idx];
      const body = req.body;
      const nextTaxProfile = sanitizeTaxProfile(
        body.taxProfile ?? req.body,
        existing.salary.taxProfile
      );
      const sUp = body.salaryUpdates || {};
      const nonNegSal = (val, fallback) => {
        if (val === void 0) return fallback;
        const n = Number(val);
        return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fallback;
      };
      const updated = {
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
          otherDeductionNote: typeof sUp.otherDeductionNote === "string" ? sUp.otherDeductionNote.trim().slice(0, 80) : existing.salary.otherDeductionNote ?? "",
          taxProfile: nextTaxProfile
        }
      };
      db.employees[idx] = updated;
      saveDb(db);
      const now = /* @__PURE__ */ new Date();
      const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const slipMonth = typeof body.month === "string" && /^\d{4}-\d{2}$/.test(body.month.trim()) ? body.month.trim() : defaultMonth;
      const statement = computePayrollAndTaxStatement({
        employee: updated,
        slipMonth,
        attendance: db.attendance,
        leaves: db.leaveRequests
      });
      res.json({
        employee: toPrivateEmployee(db, updated, true),
        statement
      });
    }
  );
  app2.post("/api/attendance/check-in", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const todayStr = getLocalDateStr();
    const nowTime = getTimeStr();
    const existing = db.attendance.find(
      (a) => a.employeeId === user.id && a.date === todayStr
    );
    if (existing && existing.checkInTime) {
      res.status(400).json({ error: "You have already checked in today." });
      return;
    }
    const wfhAllowed = isWfhAllowedForDate(db, user, todayStr);
    const { latitude, longitude } = req.body;
    let distanceMeters = null;
    if (!wfhAllowed) {
      if (!isValidLatLng(latitude, longitude)) {
        res.status(400).json({
          error: "Valid GPS coordinates are required to verify you are inside the office premises."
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
          radiusMeters: db.settings.radiusMeters
        });
        return;
      }
    }
    const nowMins = parseTimeMinutes(nowTime);
    const cutoffMins = parseTimeMinutes(db.settings.lateCutoffTime);
    const lateMinutes = nowMins > cutoffMins ? nowMins - cutoffMins : 0;
    const status = wfhAllowed ? "WFH" : lateMinutes > 0 ? "LATE" : "PRESENT";
    const notes = wfhAllowed ? "Checked in via Work From Home (geofence waived)" : lateMinutes > 0 ? `Late login by ${lateMinutes} min (cutoff ${db.settings.lateCutoffTime})` : `In-office verified (${distanceMeters}m from HQ)`;
    const record = {
      id: existing ? existing.id : `att_${user.id}_${todayStr}`,
      employeeId: user.id,
      date: todayStr,
      checkInTime: nowTime,
      checkOutTime: null,
      status,
      checkInLat: typeof latitude === "number" ? latitude : null,
      checkInLng: typeof longitude === "number" ? longitude : null,
      distanceMeters,
      isWfh: wfhAllowed,
      lateMinutes,
      workHours: 0,
      notes
    };
    if (existing) {
      const idx = db.attendance.findIndex((a) => a.id === existing.id);
      db.attendance[idx] = { ...record };
    } else {
      db.attendance.push({ ...record });
    }
    saveDb(db);
    res.json({
      record,
      message: wfhAllowed ? `Checked in remotely at ${nowTime}` : lateMinutes > 0 ? `Checked in at ${nowTime} (Late by ${lateMinutes}m)` : `Checked in at ${nowTime} (${distanceMeters}m from HQ)`
    });
  });
  app2.post("/api/attendance/check-out", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const todayStr = getLocalDateStr();
    const nowTime = getTimeStr();
    const idx = db.attendance.findIndex(
      (a) => a.employeeId === user.id && a.date === todayStr
    );
    if (idx === -1 || !db.attendance[idx].checkInTime) {
      res.status(400).json({ error: "No active check-in found for today." });
      return;
    }
    if (db.attendance[idx].checkOutTime) {
      res.status(400).json({ error: "You have already checked out today." });
      return;
    }
    const wfhAllowed = db.attendance[idx].isWfh || isWfhAllowedForDate(db, user, todayStr);
    const { latitude, longitude } = req.body;
    if (!wfhAllowed) {
      if (!isValidLatLng(latitude, longitude)) {
        res.status(400).json({
          error: "Valid GPS coordinates are required to verify you are inside the office premises for check-out."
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
          radiusMeters: db.settings.radiusMeters
        });
        return;
      }
    }
    const inMins = parseTimeMinutes(db.attendance[idx].checkInTime);
    const outMins = parseTimeMinutes(nowTime);
    const workHours = Math.max(0, Number(((outMins - inMins) / 60).toFixed(1)));
    db.attendance[idx] = {
      ...db.attendance[idx],
      checkOutTime: nowTime,
      workHours
    };
    saveDb(db);
    res.json({
      record: db.attendance[idx],
      message: `Checked out at ${nowTime} (${workHours} hrs logged)`
    });
  });
  app2.get("/api/attendance", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const monthParam = typeof req.query.month === "string" && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : getLocalDateStr().slice(0, 7);
    const canSeeAll = user.role === "ADMIN" || user.role === "HR";
    const requestedEmpId = typeof req.query.employeeId === "string" ? req.query.employeeId : user.id;
    if (!canSeeAll && requestedEmpId !== user.id) {
      res.status(403).json({ error: "Cannot view another employee attendance." });
      return;
    }
    const records = db.attendance.filter((a) => {
      if (!a.date.startsWith(monthParam)) return false;
      if (requestedEmpId === "ALL" && canSeeAll) return true;
      return a.employeeId === requestedEmpId;
    });
    res.json({ month: monthParam, records });
  });
  app2.get(
    "/api/attendance/export",
    requireAuth,
    requireHrOrAdmin,
    async (req, res) => {
      try {
        const db = req.company;
        const monthParam = typeof req.query.month === "string" && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : getLocalDateStr().slice(0, 7);
        const [yStr, mStr] = monthParam.split("-");
        const year = Number(yStr);
        const month = Number(mStr);
        const buffer = await generateMonthlyAttendanceWorkbook(db, year, month);
        res.setHeader(
          "Content-Type",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="MyHR_Attendance_${monthParam}.xlsx"`
        );
        res.send(buffer);
      } catch {
        console.error("Excel export failed.");
        res.status(500).json({ error: "Failed to generate Excel sheet." });
      }
    }
  );
  app2.get("/api/leaves", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const canSeeAll = user.role === "ADMIN" || user.role === "HR";
    const leaves = canSeeAll ? db.leaveRequests : db.leaveRequests.filter((l) => l.employeeId === user.id);
    res.json({
      leaves: [...leaves].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      balance: computeLeaveBalance(db, user.id)
    });
  });
  app2.post("/api/leaves", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const { leaveType, startDate, endDate, isHalfDay, reason } = req.body;
    const validTypes = ["CASUAL", "SICK", "EARNED", "UNPAID"];
    if (!leaveType || !validTypes.includes(leaveType)) {
      res.status(400).json({ error: "Valid leave type is required." });
      return;
    }
    if (typeof startDate !== "string" || typeof endDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      res.status(400).json({ error: "Valid start and end dates are required." });
      return;
    }
    if (typeof reason !== "string" || reason.trim().length < 3) {
      res.status(400).json({ error: "Please provide a brief reason." });
      return;
    }
    const rawDays = daysBetweenInclusive(startDate, endDate);
    if (rawDays <= 0) {
      res.status(400).json({ error: "End date cannot be before start date." });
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
      status: "PENDING",
      reviewedBy: null,
      reviewNote: "",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.leaveRequests.unshift(newLeave);
    saveDb(db);
    res.status(201).json({ leave: newLeave });
  });
  app2.patch(
    "/api/leaves/:id",
    requireAuth,
    requireHrOrAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.leaveRequests.findIndex((l) => l.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Leave request not found." });
        return;
      }
      const { status, reviewNote } = req.body;
      if (status !== "APPROVED" && status !== "REJECTED") {
        res.status(400).json({ error: "Status must be APPROVED or REJECTED." });
        return;
      }
      const leave = db.leaveRequests[idx];
      db.leaveRequests[idx] = {
        ...leave,
        status,
        reviewedBy: req.currentUser.fullName,
        reviewNote: typeof reviewNote === "string" ? reviewNote.trim().slice(0, 200) : ""
      };
      if (status === "APPROVED") {
        const start = /* @__PURE__ */ new Date(`${leave.startDate}T00:00:00`);
        const end = /* @__PURE__ */ new Date(`${leave.endDate}T00:00:00`);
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
            status: "LEAVE",
            checkInLat: null,
            checkInLng: null,
            distanceMeters: null,
            isWfh: false,
            lateMinutes: 0,
            workHours: 0,
            notes: `Approved ${leave.leaveType} leave`
          };
          if (attIdx >= 0) db.attendance[attIdx] = leaveAtt;
          else db.attendance.push(leaveAtt);
        }
      }
      saveDb(db);
      res.json({ leave: db.leaveRequests[idx] });
    }
  );
  app2.get("/api/wfh", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const canSeeAll = user.role === "ADMIN" || user.role === "HR";
    const requests = canSeeAll ? db.wfhRequests : db.wfhRequests.filter((w) => w.employeeId === user.id);
    res.json({
      wfhRequests: [...requests].sort(
        (a, b) => b.createdAt.localeCompare(a.createdAt)
      )
    });
  });
  app2.post("/api/wfh", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const { startDate, endDate, reason } = req.body;
    if (typeof startDate !== "string" || typeof endDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      res.status(400).json({ error: "Valid start and end dates are required." });
      return;
    }
    if (daysBetweenInclusive(startDate, endDate) <= 0) {
      res.status(400).json({ error: "End date cannot be before start date." });
      return;
    }
    if (typeof reason !== "string" || reason.trim().length < 3) {
      res.status(400).json({ error: "Please provide a brief reason for WFH." });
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
      status: "PENDING",
      reviewedBy: null,
      reviewNote: "",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.wfhRequests.unshift(newReq);
    saveDb(db);
    res.status(201).json({ wfhRequest: newReq });
  });
  app2.patch(
    "/api/wfh/:id",
    requireAuth,
    requireHrOrAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.wfhRequests.findIndex((w) => w.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "WFH request not found." });
        return;
      }
      const { status, reviewNote } = req.body;
      if (status !== "APPROVED" && status !== "REJECTED") {
        res.status(400).json({ error: "Status must be APPROVED or REJECTED." });
        return;
      }
      db.wfhRequests[idx] = {
        ...db.wfhRequests[idx],
        status,
        reviewedBy: req.currentUser.fullName,
        reviewNote: typeof reviewNote === "string" ? reviewNote.trim().slice(0, 200) : ""
      };
      saveDb(db);
      res.json({ wfhRequest: db.wfhRequests[idx] });
    }
  );
  app2.get("/api/structure", requireAuth, (req, res) => {
    const db = req.company;
    res.json({
      departments: db.departments,
      levelLeavePolicies: db.levelLeavePolicies,
      branches: db.branches,
      holidays: db.holidays,
      announcements: db.announcements,
      settings: db.settings
    });
  });
  app2.post(
    "/api/admin/employees/verify-fields",
    verifyLimiter,
    requireAuth,
    requireAdmin,
    async (req, res) => {
      const db = req.company;
      const body = req.body;
      const codeProvided = body.employeeCode !== void 0;
      const rawCode = typeof body.employeeCode === "string" ? body.employeeCode.trim().toUpperCase() : "";
      const rawPan = typeof body.panNumber === "string" ? body.panNumber.trim().toUpperCase() : "";
      const rawAadhaar = typeof body.aadhaarNumber === "string" ? body.aadhaarNumber.trim() : "";
      const rawUan = typeof body.uanNumber === "string" ? body.uanNumber.trim() : "";
      const rawEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const codeNonEmpty = rawCode.length > 0;
      const codeMatch = rawCode ? db.employees.find(
        (e) => e.employeeCode.trim().toUpperCase() === rawCode
      ) : void 0;
      const codeUnique = !codeMatch;
      const codeOk = codeNonEmpty && codeUnique;
      const panFormatValid = PAN_REGEX.test(rawPan);
      const panUnique = !rawPan || !db.employees.some(
        (e) => (e.panNumber || "").trim().toUpperCase() === rawPan
      );
      const aadhaarFormatValid = AADHAAR_REGEX.test(rawAadhaar);
      const aadhaarUnique = !rawAadhaar || !db.employees.some(
        (e) => (e.aadhaarNumber || "").trim() === rawAadhaar
      );
      const uanFormatValid = UAN_REGEX.test(rawUan);
      const uanUnique = !rawUan || !db.employees.some(
        (e) => (e.salary?.uanNumber || "").trim() === rawUan
      );
      const emailFormatValid = WORK_EMAIL_REGEX.test(rawEmail);
      const emailUnique = !rawEmail || !db.employees.some((e) => e.email.trim().toLowerCase() === rawEmail);
      const mxInfo = emailFormatValid ? await checkEmailDomainMx(rawEmail) : { mxVerified: false };
      const panOk = panFormatValid && panUnique;
      const aadhaarOk = aadhaarFormatValid && aadhaarUnique;
      const uanOk = uanFormatValid && uanUnique;
      const emailOk = emailFormatValid && emailUnique;
      res.json({
        employeeCode: {
          valid: codeOk,
          message: !codeNonEmpty ? "Employee ID is required." : !codeUnique ? `Employee ID ${rawCode} is already assigned to ${codeMatch?.fullName || "another employee"}.` : `Unique Employee ID verified (${rawCode}).`
        },
        pan: {
          valid: panOk,
          message: !panFormatValid ? "PAN must be 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F)." : !panUnique ? "PAN Number is already registered to another employee." : "Verified PAN format (5 letters, 4 digits, 1 letter)."
        },
        aadhaar: {
          valid: aadhaarOk,
          message: !aadhaarFormatValid ? "Aadhaar Number must be 12 numeric characters only." : !aadhaarUnique ? "Aadhaar Number is already registered to another employee." : "Verified 12-digit Aadhaar Number."
        },
        uan: {
          valid: uanOk,
          message: !uanFormatValid ? "UAN Number must be strictly 12 numeric digits (e.g. 100948271102)." : !uanUnique ? "UAN Number is already assigned to another employee." : "Verified 12-digit UAN Number."
        },
        workEmail: {
          valid: emailOk,
          mxVerified: mxInfo.mxVerified,
          mxHost: mxInfo.mxHost,
          message: !emailFormatValid ? "Enter a valid work email address (e.g. name@company.com)." : !emailUnique ? "Work Email is already registered in this company portal." : mxInfo.mxVerified ? `Verified & domain mail server confirmed (${mxInfo.mxHost}).` : "Format verified & available for portal registration confirmation."
        },
        allVerified: (!codeProvided || codeOk) && panOk && aadhaarOk && uanOk && emailOk
      });
    }
  );
  app2.post("/api/admin/employees", requireAuth, requireAdmin, async (req, res) => {
    const db = req.company;
    const body = req.body;
    if (!body.employeeCode || !body.fullName || !body.email || !body.department || !body.designation) {
      res.status(400).json({
        error: "Employee ID, full name, work email, department, and designation are required."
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
        error: "Please enter a valid Work Email address (e.g. name@company.com)."
      });
      return;
    }
    if (db.employees.some(
      (e) => e.email.trim().toLowerCase() === cleanEmail.toLowerCase()
    )) {
      res.status(409).json({
        error: `Work Email ${cleanEmail} is already registered in this company portal.`
      });
      return;
    }
    const rawPan = typeof body.panNumber === "string" ? body.panNumber.trim().toUpperCase() : "";
    const rawAadhaar = typeof body.aadhaarNumber === "string" ? body.aadhaarNumber.trim() : "";
    const rawUan = typeof body.salary?.uanNumber === "string" ? body.salary.uanNumber.trim() : "";
    if (!rawPan || !PAN_REGEX.test(rawPan)) {
      res.status(400).json({
        error: "PAN Number must follow the fixed 10-character format: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F)."
      });
      return;
    }
    if (db.employees.some(
      (e) => (e.panNumber || "").trim().toUpperCase() === rawPan
    )) {
      res.status(409).json({
        error: `PAN Number ${rawPan} is already registered to another employee.`
      });
      return;
    }
    if (!rawAadhaar || !AADHAAR_REGEX.test(rawAadhaar)) {
      res.status(400).json({
        error: "Aadhaar Number must be verified and strictly 12 characters (digits only)."
      });
      return;
    }
    if (db.employees.some((e) => (e.aadhaarNumber || "").trim() === rawAadhaar)) {
      res.status(409).json({
        error: "This Aadhaar Number is already registered to another employee."
      });
      return;
    }
    if (!rawUan || !UAN_REGEX.test(rawUan)) {
      res.status(400).json({
        error: "UAN Number must be verified and strictly 12 digits (e.g. 100948271102)."
      });
      return;
    }
    if (db.employees.some((e) => (e.salary?.uanNumber || "").trim() === rawUan)) {
      res.status(409).json({
        error: `UAN Number ${rawUan} is already assigned to another employee.`
      });
      return;
    }
    const code = body.employeeCode.trim().toUpperCase();
    const existingByCode = db.employees.find(
      (e) => e.employeeCode.trim().toUpperCase() === code
    );
    if (existingByCode) {
      res.status(409).json({
        error: `Employee ID ${code} is already assigned to ${existingByCode.fullName}. Duplicate Employee IDs are not allowed.`
      });
      return;
    }
    const parsedGender = parseGender(body.gender) ?? "MALE";
    const avatarCheck = sanitizeAvatarUrl(body.avatarUrl, parsedGender);
    if (!avatarCheck.ok) {
      res.status(400).json({ error: avatarCheck.error });
      return;
    }
    const avatarUrl = avatarCheck.value;
    const panMasked = `${rawPan.slice(0, 5)}****${rawPan.slice(-1)}`;
    const nonNeg = (val, fallback = 0) => {
      const n = Number(val ?? fallback);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
    };
    const rawAccNumber = typeof body.salary?.accountNumber === "string" ? body.salary.accountNumber.replace(/\s+/g, "").trim().slice(0, 24) : "";
    const derivedLast4 = rawAccNumber ? rawAccNumber.slice(-4) : typeof body.salary?.accountLast4 === "string" ? body.salary.accountLast4.trim().slice(0, 4) : "";
    const cleanInitialPassword = String(body.password || "").trim();
    const newEmployee = {
      id: `emp_${Date.now()}`,
      employeeCode: code,
      passwordHash: hashPassword(cleanInitialPassword),
      passwordVault: encryptPasswordVault(cleanInitialPassword),
      fullName: body.fullName.trim().slice(0, 80),
      email: cleanEmail.slice(0, 120),
      personalEmail: typeof body.personalEmail === "string" ? body.personalEmail.trim().slice(0, 120) : "",
      phone: typeof body.phone === "string" && body.phone.trim() ? body.phone.trim().slice(0, 30) : "Not provided at joining",
      emergencyContactName: typeof body.emergencyContactName === "string" ? body.emergencyContactName.trim().slice(0, 80) : "",
      emergencyContactPhone: typeof body.emergencyContactPhone === "string" ? body.emergencyContactPhone.trim().slice(0, 30) : "",
      bloodGroup: typeof body.bloodGroup === "string" ? body.bloodGroup.trim().slice(0, 10) : "",
      gender: parsedGender,
      nationality: typeof body.nationality === "string" ? body.nationality.trim().slice(0, 60) : "",
      address: typeof body.address === "string" ? body.address.trim().slice(0, 200) : "",
      panNumber: rawPan,
      aadhaarNumber: rawAadhaar,
      department: body.department.trim(),
      ...typeof body.level === "string" && body.level.trim() ? { level: body.level.trim().slice(0, 40) } : {},
      designation: body.designation.trim().slice(0, 80),
      role: body.role === "ADMIN" || body.role === "HR" ? body.role : "EMPLOYEE",
      reportingManagerId: body.reportingManagerId || "emp_admin_001",
      officeBranch: body.officeBranch || db.settings.headquartersName,
      joiningDate: typeof body.joiningDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.joiningDate.trim()) ? body.joiningDate.trim() : getLocalDateStr(),
      avatarUrl,
      workMode: body.workMode || "ONSITE",
      isWfhExempt: Boolean(body.isWfhExempt || body.workMode === "WFH"),
      shiftName: body.shiftName || "General Day Shift",
      shiftStartTime: body.shiftStartTime || db.settings.shiftStartTime,
      shiftEndTime: body.shiftEndTime || db.settings.shiftEndTime,
      status: "ACTIVE",
      salary: {
        basic: nonNeg(body.salary?.basic, 5e4),
        hra: nonNeg(body.salary?.hra, 2e4),
        medicalAllowance: nonNeg(body.salary?.medicalAllowance, 0),
        conveyance: nonNeg(body.salary?.conveyance, 2500),
        specialAllowance: nonNeg(body.salary?.specialAllowance, 15e3),
        overtimeAllowance: nonNeg(body.salary?.overtimeAllowance, 0),
        internetAllowance: nonNeg(body.salary?.internetAllowance, 0),
        pfDeduction: nonNeg(body.salary?.pfDeduction, 6e3),
        professionalTax: nonNeg(body.salary?.professionalTax, 200),
        tds: nonNeg(body.salary?.tds, 5e3),
        medicalInsuranceDeduction: nonNeg(body.salary?.medicalInsuranceDeduction, 0),
        otherDeduction: nonNeg(body.salary?.otherDeduction, 0),
        otherDeductionNote: typeof body.salary?.otherDeductionNote === "string" ? body.salary.otherDeductionNote.trim().slice(0, 80) : "",
        bankName: typeof body.salary?.bankName === "string" ? body.salary.bankName.trim().slice(0, 80) : "",
        accountHolderName: typeof body.salary?.accountHolderName === "string" ? body.salary.accountHolderName.trim().slice(0, 80) : body.fullName.trim().slice(0, 80),
        accountNumber: rawAccNumber,
        accountLast4: derivedLast4,
        ifscCode: typeof body.salary?.ifscCode === "string" ? body.salary.ifscCode.trim().toUpperCase().slice(0, 15) : "",
        bankBranch: typeof body.salary?.bankBranch === "string" ? body.salary.bankBranch.trim().slice(0, 100) : "",
        accountType: body.salary?.accountType === "SAVINGS" || body.salary?.accountType === "CURRENT" || body.salary?.accountType === "SALARY" ? body.salary.accountType : "SALARY",
        upiId: typeof body.salary?.upiId === "string" ? body.salary.upiId.trim().slice(0, 80) : "",
        panMasked,
        uanNumber: rawUan,
        currency: body.salary?.currency || "INR",
        taxProfile: sanitizeTaxProfile(body.salary?.taxProfile)
      },
      editedSharedFields: []
    };
    const portalUrl = resolveSafePortalUrl(req);
    const registrationConfirmation = await dispatchPortalRegistrationConfirmation({
      employeeId: newEmployee.id,
      employeeCode: newEmployee.employeeCode,
      fullName: newEmployee.fullName,
      recipientEmail: newEmployee.email,
      companyName: db.settings.companyName,
      companyCode: db.companyCode,
      joiningDate: newEmployee.joiningDate,
      designation: newEmployee.designation,
      department: newEmployee.department,
      portalUrl
    });
    db.employees.push(newEmployee);
    db.portalConfirmations = [
      registrationConfirmation,
      ...db.portalConfirmations || []
    ].slice(0, 50);
    saveDb(db);
    res.status(201).json({
      employee: toPrivateEmployee(db, newEmployee, true),
      registrationConfirmation
    });
  });
  app2.put(
    "/api/admin/employees/:id",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.employees.findIndex((e) => e.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Employee not found." });
        return;
      }
      const existing = db.employees[idx];
      const body = req.body;
      if (typeof body.employeeCode === "string" && body.employeeCode.trim()) {
        const nextCode = body.employeeCode.trim().toUpperCase();
        const codeCollision = db.employees.find(
          (e) => e.id !== existing.id && e.employeeCode.trim().toUpperCase() === nextCode
        );
        if (codeCollision) {
          res.status(409).json({
            error: `Employee ID ${nextCode} is already assigned to ${codeCollision.fullName}.`
          });
          return;
        }
      }
      if (typeof body.email === "string") {
        const nextEmail = body.email.trim();
        if (!WORK_EMAIL_REGEX.test(nextEmail)) {
          res.status(400).json({ error: "Please enter a valid Work Email address." });
          return;
        }
        if (db.employees.some(
          (e) => e.id !== existing.id && e.email.trim().toLowerCase() === nextEmail.toLowerCase()
        )) {
          res.status(409).json({
            error: `Work Email ${nextEmail} is already registered to another employee.`
          });
          return;
        }
      }
      if (typeof body.panNumber === "string" && body.panNumber.trim()) {
        const nextPan = body.panNumber.trim().toUpperCase();
        if (!nextPan.includes("*")) {
          if (!PAN_REGEX.test(nextPan)) {
            res.status(400).json({
              error: "PAN Number must follow the fixed 10-character format: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F)."
            });
            return;
          }
          if (db.employees.some(
            (e) => e.id !== existing.id && (e.panNumber || "").trim().toUpperCase() === nextPan
          )) {
            res.status(409).json({
              error: `PAN Number ${nextPan} is already assigned to another employee.`
            });
            return;
          }
        }
      }
      if (typeof body.aadhaarNumber === "string" && body.aadhaarNumber.trim()) {
        const nextAadhaar = body.aadhaarNumber.trim();
        if (!AADHAAR_REGEX.test(nextAadhaar)) {
          res.status(400).json({
            error: "Aadhaar Number must be verified and strictly 12 characters (digits only)."
          });
          return;
        }
        if (db.employees.some(
          (e) => e.id !== existing.id && (e.aadhaarNumber || "").trim() === nextAadhaar
        )) {
          res.status(409).json({
            error: "This Aadhaar Number is already registered to another employee."
          });
          return;
        }
      }
      if (typeof body.salary?.uanNumber === "string" && body.salary.uanNumber.trim() && body.salary.uanNumber.trim() !== "Not Assigned") {
        const nextUan = body.salary.uanNumber.trim();
        if (!UAN_REGEX.test(nextUan)) {
          res.status(400).json({
            error: "UAN Number must be strictly 12 digits (e.g. 100948271102)."
          });
          return;
        }
        if (db.employees.some(
          (e) => e.id !== existing.id && (e.salary?.uanNumber || "").trim() === nextUan
        )) {
          res.status(409).json({
            error: `UAN Number ${nextUan} is already assigned to another employee.`
          });
          return;
        }
      }
      const editGender = parseGender(body.gender) ?? existing.gender;
      let editAvatarUrl = existing.avatarUrl;
      if (body.avatarUrl !== void 0) {
        const avCheck = sanitizeAvatarUrl(body.avatarUrl, editGender);
        if (!avCheck.ok) {
          res.status(400).json({ error: avCheck.error });
          return;
        }
        editAvatarUrl = avCheck.value;
      } else if (editGender && (!existing.avatarUrl || existing.avatarUrl.startsWith("emoji:"))) {
        editAvatarUrl = genderPlaceholderAvatar(editGender);
      }
      const editAccNumber = typeof body.salary?.accountNumber === "string" ? body.salary.accountNumber.replace(/\s+/g, "").trim().slice(0, 24) : existing.salary.accountNumber ?? "";
      const editAccLast4 = editAccNumber ? editAccNumber.slice(-4) : typeof body.salary?.accountLast4 === "string" && body.salary.accountLast4.trim() ? body.salary.accountLast4.trim().slice(0, 4) : existing.salary.accountLast4;
      const nextRole = existing.employeeCode === "ADMIN-001" ? "ADMIN" : body.role === "ADMIN" || body.role === "HR" || body.role === "EMPLOYEE" ? body.role : existing.role;
      const nextStatus = existing.employeeCode === "ADMIN-001" ? "ACTIVE" : body.status === "ACTIVE" || body.status === "INACTIVE" ? body.status : existing.status;
      const shouldRevokeTokens = nextRole !== existing.role || nextStatus !== existing.status;
      const nonNegSal = (val, fallback) => {
        if (val === void 0) return fallback;
        const n = Number(val);
        return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fallback;
      };
      const validTime = (val, fallback) => typeof val === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(val.trim()) ? val.trim() : fallback;
      const updated = {
        ...existing,
        ...shouldRevokeTokens ? { tokenVersion: (existing.tokenVersion ?? 1) + 1 } : {},
        fullName: typeof body.fullName === "string" && body.fullName.trim() ? body.fullName.trim().slice(0, 80) : existing.fullName,
        email: typeof body.email === "string" && body.email.trim() ? body.email.trim().slice(0, 120) : existing.email,
        personalEmail: typeof body.personalEmail === "string" ? body.personalEmail.trim().slice(0, 120) : existing.personalEmail,
        phone: typeof body.phone === "string" ? body.phone.trim().slice(0, 30) : existing.phone,
        emergencyContactName: typeof body.emergencyContactName === "string" ? body.emergencyContactName.trim().slice(0, 80) : existing.emergencyContactName,
        emergencyContactPhone: typeof body.emergencyContactPhone === "string" ? body.emergencyContactPhone.trim().slice(0, 30) : existing.emergencyContactPhone,
        bloodGroup: typeof body.bloodGroup === "string" ? body.bloodGroup.trim().slice(0, 10) : existing.bloodGroup,
        ...editGender ? { gender: editGender } : {},
        nationality: typeof body.nationality === "string" ? body.nationality.trim().slice(0, 60) : existing.nationality,
        avatarUrl: editAvatarUrl,
        address: typeof body.address === "string" ? body.address.trim().slice(0, 200) : existing.address,
        panNumber: typeof body.panNumber === "string" && body.panNumber.trim() ? body.panNumber.trim().toUpperCase().slice(0, 15) : existing.panNumber,
        aadhaarNumber: typeof body.aadhaarNumber === "string" && body.aadhaarNumber.trim() ? body.aadhaarNumber.replace(/[\s-]/g, "").trim().slice(0, 16) : existing.aadhaarNumber,
        department: typeof body.department === "string" && body.department.trim() ? body.department.trim() : existing.department,
        level: typeof body.level === "string" ? body.level.trim().slice(0, 40) || void 0 : existing.level,
        designation: typeof body.designation === "string" && body.designation.trim() ? body.designation.trim().slice(0, 80) : existing.designation,
        role: nextRole,
        reportingManagerId: body.reportingManagerId !== void 0 ? body.reportingManagerId : existing.reportingManagerId,
        officeBranch: typeof body.officeBranch === "string" ? body.officeBranch.trim() : existing.officeBranch,
        joiningDate: typeof body.joiningDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.joiningDate.trim()) ? body.joiningDate.trim() : existing.joiningDate,
        workMode: body.workMode === "ONSITE" || body.workMode === "HYBRID" || body.workMode === "WFH" ? body.workMode : existing.workMode,
        isWfhExempt: typeof body.isWfhExempt === "boolean" ? body.isWfhExempt : existing.isWfhExempt,
        shiftStartTime: validTime(body.shiftStartTime, existing.shiftStartTime),
        shiftEndTime: validTime(body.shiftEndTime, existing.shiftEndTime),
        status: nextStatus,
        salary: body.salary ? {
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
          otherDeductionNote: typeof body.salary.otherDeductionNote === "string" ? body.salary.otherDeductionNote.trim().slice(0, 80) : existing.salary.otherDeductionNote ?? "",
          bankName: typeof body.salary.bankName === "string" ? body.salary.bankName.trim().slice(0, 80) : existing.salary.bankName,
          accountHolderName: typeof body.salary.accountHolderName === "string" ? body.salary.accountHolderName.trim().slice(0, 80) : existing.salary.accountHolderName ?? existing.fullName,
          accountNumber: editAccNumber,
          accountLast4: editAccLast4,
          ifscCode: typeof body.salary.ifscCode === "string" ? body.salary.ifscCode.trim().toUpperCase().slice(0, 15) : existing.salary.ifscCode ?? "",
          bankBranch: typeof body.salary.bankBranch === "string" ? body.salary.bankBranch.trim().slice(0, 100) : existing.salary.bankBranch ?? "",
          accountType: body.salary.accountType === "SAVINGS" || body.salary.accountType === "CURRENT" || body.salary.accountType === "SALARY" ? body.salary.accountType : existing.salary.accountType ?? "SALARY",
          upiId: typeof body.salary.upiId === "string" ? body.salary.upiId.trim().slice(0, 80) : existing.salary.upiId ?? "",
          panMasked: typeof body.panNumber === "string" && body.panNumber.trim().length >= 6 ? `${body.panNumber.trim().toUpperCase().slice(0, 5)}****${body.panNumber.trim().toUpperCase().slice(-1)}` : body.salary.panMasked || existing.salary.panMasked,
          uanNumber: typeof body.salary.uanNumber === "string" ? body.salary.uanNumber.trim().slice(0, 20) : existing.salary.uanNumber,
          currency: body.salary.currency || existing.salary.currency,
          taxProfile: sanitizeTaxProfile(
            body.salary.taxProfile,
            existing.salary.taxProfile
          )
        } : existing.salary,
        leaveOverride: body.leaveOverride === null ? null : body.leaveOverride && typeof body.leaveOverride === "object" && Number.isFinite(Number(body.leaveOverride.casualTotal)) && Number.isFinite(Number(body.leaveOverride.sickTotal)) && Number.isFinite(Number(body.leaveOverride.earnedTotal)) ? {
          casualTotal: Math.max(0, Math.min(365, Math.round(Number(body.leaveOverride.casualTotal)))),
          sickTotal: Math.max(0, Math.min(365, Math.round(Number(body.leaveOverride.sickTotal)))),
          earnedTotal: Math.max(0, Math.min(365, Math.round(Number(body.leaveOverride.earnedTotal))))
        } : existing.leaveOverride
      };
      db.employees[idx] = updated;
      saveDb(db);
      res.json({ employee: toPrivateEmployee(db, updated, true) });
    }
  );
  app2.get(
    "/api/admin/employees/:id/password",
    adminSecretLimiter,
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const emp = db.employees.find((e) => e.id === req.params.id);
      if (!emp) {
        res.status(404).json({ error: "Employee not found." });
        return;
      }
      const revealed = decryptPasswordVault(emp.passwordVault);
      res.json({
        employeeCode: emp.employeeCode,
        password: revealed
      });
    }
  );
  app2.put(
    "/api/admin/employees/:id/password",
    adminSecretLimiter,
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.employees.findIndex((e) => e.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Employee not found." });
        return;
      }
      const { newPassword } = req.body;
      const pwdError = validateNewPassword(newPassword);
      if (pwdError) {
        res.status(400).json({ error: pwdError });
        return;
      }
      const trimmed = newPassword.trim();
      db.employees[idx].passwordHash = hashPassword(trimmed);
      db.employees[idx].passwordVault = encryptPasswordVault(trimmed);
      db.employees[idx].tokenVersion = (db.employees[idx].tokenVersion ?? 1) + 1;
      saveDb(db);
      res.json({
        message: `Password updated for ${db.employees[idx].fullName} (${db.employees[idx].employeeCode}).`
      });
    }
  );
  app2.delete(
    "/api/admin/employees/:id",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const targetId = req.params.id;
      const idx = db.employees.findIndex((e) => e.id === targetId);
      if (idx === -1) {
        res.status(404).json({ error: "Employee not found." });
        return;
      }
      const target = db.employees[idx];
      if (target.id === req.currentUser.id) {
        res.status(400).json({ error: "You cannot remove your own active Admin account." });
        return;
      }
      if (target.employeeCode === "ADMIN-001") {
        res.status(400).json({ error: "Primary company administrator cannot be removed." });
        return;
      }
      db.employees.splice(idx, 1);
      db.employees.forEach((emp) => {
        if (emp.reportingManagerId === targetId) {
          emp.reportingManagerId = null;
        }
      });
      db.departments.forEach((dept) => {
        if (dept.headEmployeeId === targetId) {
          dept.headEmployeeId = null;
          dept.headName = "Unassigned";
        }
      });
      db.assets.forEach((ast) => {
        if (ast.assignedToId === targetId) {
          ast.assignedToId = null;
          ast.assignedToName = null;
          ast.assignedDate = null;
          ast.status = "AVAILABLE";
        }
      });
      saveDb(db);
      res.json({
        message: `Removed ${target.fullName} (${target.employeeCode}) from the portal.`
      });
    }
  );
  app2.put("/api/admin/settings", requireAuth, requireAdmin, (req, res) => {
    const db = req.company;
    const body = req.body;
    if (typeof body.companyName === "string" && body.companyName.trim()) {
      db.settings.companyName = body.companyName.trim().slice(0, 80);
    }
    if (typeof body.logoUrl === "string") {
      const trimmedLogo = body.logoUrl.trim();
      if (!trimmedLogo) {
        db.settings.logoUrl = "";
      } else if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmedLogo) && trimmedLogo.length <= 45e4) {
        db.settings.logoUrl = trimmedLogo;
      } else {
        let validHttpUrl = false;
        try {
          const parsed = new URL(trimmedLogo);
          const isLocalHttp = parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
          validHttpUrl = (parsed.protocol === "https:" || isLocalHttp) && trimmedLogo.length <= 500;
        } catch {
          validHttpUrl = false;
        }
        if (!validHttpUrl) {
          res.status(400).json({
            error: "Company logo must be a valid image upload (PNG, JPG, WEBP, GIF) or https:// image URL."
          });
          return;
        }
        db.settings.logoUrl = trimmedLogo;
      }
    }
    if (typeof body.tagline === "string") {
      db.settings.tagline = body.tagline.trim().slice(0, 140);
    }
    if (typeof body.legalName === "string") {
      db.settings.legalName = body.legalName.trim().slice(0, 120);
    }
    if (typeof body.companyType === "string") {
      db.settings.companyType = body.companyType.trim().slice(0, 60);
    }
    if (typeof body.industry === "string") {
      db.settings.industry = body.industry.trim().slice(0, 80);
    }
    if (typeof body.foundedYear === "string") {
      db.settings.foundedYear = body.foundedYear.trim().slice(0, 10);
    }
    if (typeof body.website === "string") {
      const trimmedSite = body.website.trim().slice(0, 160);
      if (!trimmedSite) {
        db.settings.website = "";
      } else {
        const candidateSite = /^https?:\/\//i.test(trimmedSite) ? trimmedSite : `https://${trimmedSite}`;
        try {
          const parsedSite = new URL(candidateSite);
          if (parsedSite.protocol !== "https:" && parsedSite.protocol !== "http:") {
            res.status(400).json({ error: "Company website must be a valid http/https URL." });
            return;
          }
          db.settings.website = parsedSite.toString().slice(0, 160);
        } catch {
          res.status(400).json({ error: "Company website must be a valid URL." });
          return;
        }
      }
    }
    if (typeof body.supportEmail === "string") {
      const trimmedSupport = body.supportEmail.trim().slice(0, 120);
      if (trimmedSupport && !WORK_EMAIL_REGEX.test(trimmedSupport)) {
        res.status(400).json({ error: "Please enter a valid HR/Support email address." });
        return;
      }
      db.settings.supportEmail = trimmedSupport;
    }
    if (typeof body.contactPhone === "string") {
      db.settings.contactPhone = body.contactPhone.trim().slice(0, 40);
    }
    if (typeof body.cinNumber === "string") {
      db.settings.cinNumber = body.cinNumber.trim().toUpperCase().slice(0, 30);
    }
    if (typeof body.gstNumber === "string") {
      db.settings.gstNumber = body.gstNumber.trim().toUpperCase().slice(0, 25);
    }
    if (typeof body.companyPanNumber === "string") {
      db.settings.companyPanNumber = body.companyPanNumber.trim().toUpperCase().slice(0, 20);
    }
    if (typeof body.tanNumber === "string") {
      db.settings.tanNumber = body.tanNumber.trim().toUpperCase().slice(0, 20);
    }
    if (typeof body.aboutCompany === "string") {
      db.settings.aboutCompany = body.aboutCompany.trim().slice(0, 800);
    }
    if (typeof body.headquartersName === "string" && body.headquartersName.trim()) {
      db.settings.headquartersName = body.headquartersName.trim().slice(0, 80);
    }
    if (typeof body.address === "string" && body.address.trim()) {
      db.settings.address = body.address.trim().slice(0, 200);
    }
    if (typeof body.latitude === "number" && Number.isFinite(body.latitude) && body.latitude >= -90 && body.latitude <= 90) {
      db.settings.latitude = body.latitude;
    }
    if (typeof body.longitude === "number" && Number.isFinite(body.longitude) && body.longitude >= -180 && body.longitude <= 180) {
      db.settings.longitude = body.longitude;
    }
    if (typeof body.radiusMeters === "number" && Number.isFinite(body.radiusMeters)) {
      db.settings.radiusMeters = Math.min(150, Math.max(20, Math.round(body.radiusMeters)));
    }
    if (typeof body.shiftStartTime === "string" && /^\d{2}:\d{2}$/.test(body.shiftStartTime)) {
      db.settings.shiftStartTime = body.shiftStartTime;
    }
    if (typeof body.lateCutoffTime === "string" && /^\d{2}:\d{2}$/.test(body.lateCutoffTime)) {
      db.settings.lateCutoffTime = body.lateCutoffTime;
    }
    if (typeof body.shiftEndTime === "string" && /^\d{2}:\d{2}$/.test(body.shiftEndTime)) {
      db.settings.shiftEndTime = body.shiftEndTime;
    }
    if (Array.isArray(body.workingDays)) {
      const cleaned = Array.from(
        new Set(
          body.workingDays.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        )
      ).sort((a, b) => a - b);
      if (cleaned.length > 0) {
        db.settings.workingDays = cleaned;
      }
    }
    saveDb(db);
    res.json({ settings: db.settings });
  });
  app2.post(
    "/api/admin/announcements",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const { title, body, category } = req.body;
      if (!title?.trim() || !body?.trim()) {
        res.status(400).json({ error: "Title and message are required." });
        return;
      }
      const ann = {
        id: `ann_${Date.now()}`,
        title: title.trim().slice(0, 100),
        body: body.trim().slice(0, 600),
        category: category || "GENERAL",
        authorName: req.currentUser.fullName,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.announcements.unshift(ann);
      saveDb(db);
      res.status(201).json({ announcement: ann });
    }
  );
  app2.post(
    "/api/admin/departments",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const { name, code, level, wing, description, headEmployeeId } = req.body;
      if (!name?.trim() || !code?.trim()) {
        res.status(400).json({ error: "Department name and code are required." });
        return;
      }
      if (!level?.trim()) {
        res.status(400).json({ error: "Department level is mandatory." });
        return;
      }
      const cleanLevel = level.trim().slice(0, 40);
      const cleanWing = typeof wing === "string" ? wing.trim().slice(0, 40) : "";
      const floorZone = cleanWing ? `${cleanLevel} \xB7 ${cleanWing}` : cleanLevel;
      const head = headEmployeeId ? db.employees.find((e) => e.id === headEmployeeId) : void 0;
      const dept = {
        id: `dept_${Date.now()}`,
        name: name.trim().slice(0, 60),
        code: code.trim().toUpperCase().slice(0, 8),
        headEmployeeId: head ? head.id : null,
        headName: head ? head.fullName : "Unassigned",
        level: cleanLevel,
        ...cleanWing ? { wing: cleanWing } : {},
        floorZone,
        description: (description || "Company functional division.").trim().slice(0, 200)
      };
      db.departments.push(dept);
      if (!db.levelLeavePolicies.some(
        (p) => p.level.trim().toLowerCase() === cleanLevel.toLowerCase()
      )) {
        db.levelLeavePolicies.push({
          level: cleanLevel,
          casualTotal: 12,
          sickTotal: 8,
          earnedTotal: 15
        });
      }
      saveDb(db);
      res.status(201).json({ department: dept });
    }
  );
  app2.put(
    "/api/admin/departments/:id",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.departments.findIndex((d) => d.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Department not found." });
        return;
      }
      const existing = db.departments[idx];
      const { name, code, level, wing, description } = req.body;
      if (!name?.trim() || !code?.trim()) {
        res.status(400).json({ error: "Department name and code are required." });
        return;
      }
      if (!level?.trim()) {
        res.status(400).json({ error: "Department level is mandatory." });
        return;
      }
      const cleanName = name.trim().slice(0, 60);
      const cleanCode = code.trim().toUpperCase().slice(0, 8);
      const cleanLevel = level.trim().slice(0, 40);
      const cleanWing = typeof wing === "string" ? wing.trim().slice(0, 40) : "";
      const floorZone = cleanWing ? `${cleanLevel} \xB7 ${cleanWing}` : cleanLevel;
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
        wing: cleanWing || void 0,
        floorZone,
        description: typeof description === "string" && description.trim() ? description.trim().slice(0, 200) : existing.description
      };
      if (!db.levelLeavePolicies.some(
        (p) => p.level.trim().toLowerCase() === cleanLevel.toLowerCase()
      )) {
        db.levelLeavePolicies.push({
          level: cleanLevel,
          casualTotal: 12,
          sickTotal: 8,
          earnedTotal: 15
        });
      }
      saveDb(db);
      res.json({ department: db.departments[idx] });
    }
  );
  app2.post(
    "/api/admin/holidays",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const { date, name, type } = req.body;
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !name?.trim()) {
        res.status(400).json({ error: "Valid holiday date and name are required." });
        return;
      }
      const holiday = {
        id: `hol_${Date.now()}`,
        date,
        name: name.trim().slice(0, 80),
        type: type || "COMPANY"
      };
      db.holidays.push(holiday);
      db.holidays.sort((a, b) => a.date.localeCompare(b.date));
      saveDb(db);
      res.status(201).json({ holiday });
    }
  );
  app2.delete(
    "/api/admin/announcements/:id",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.announcements.findIndex((a) => a.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Announcement not found." });
        return;
      }
      db.announcements.splice(idx, 1);
      saveDb(db);
      res.json({ ok: true });
    }
  );
  app2.delete(
    "/api/admin/departments/:id",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.departments.findIndex((d) => d.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Department not found." });
        return;
      }
      db.departments.splice(idx, 1);
      saveDb(db);
      res.json({ ok: true });
    }
  );
  app2.put(
    "/api/admin/leave-policies",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const { level, casualTotal, sickTotal, earnedTotal } = req.body;
      if (!level?.trim()) {
        res.status(400).json({ error: "Level name is required." });
        return;
      }
      const c = Number(casualTotal);
      const s = Number(sickTotal);
      const e = Number(earnedTotal);
      if (!Number.isFinite(c) || !Number.isFinite(s) || !Number.isFinite(e) || c < 0 || s < 0 || e < 0 || c > 365 || s > 365 || e > 365) {
        res.status(400).json({
          error: "Casual, Sick, and Earned leave totals must be between 0 and 365 days."
        });
        return;
      }
      const cleanLevel = level.trim().slice(0, 40);
      const policy = {
        level: cleanLevel,
        casualTotal: Math.round(c),
        sickTotal: Math.round(s),
        earnedTotal: Math.round(e)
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
  app2.delete(
    "/api/admin/leave-policies/:level",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const targetLevel = decodeURIComponent(req.params.level).trim().toLowerCase();
      const idx = db.levelLeavePolicies.findIndex(
        (p) => p.level.trim().toLowerCase() === targetLevel
      );
      if (idx === -1) {
        res.status(404).json({ error: "Level leave policy not found." });
        return;
      }
      db.levelLeavePolicies.splice(idx, 1);
      saveDb(db);
      res.json({ ok: true, levelLeavePolicies: db.levelLeavePolicies });
    }
  );
  app2.post(
    "/api/admin/branches",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const { name, city, address, capacity, facilities } = req.body;
      if (!name?.trim() || !city?.trim()) {
        res.status(400).json({ error: "Branch name and city are required." });
        return;
      }
      const cleanFacilities = Array.isArray(facilities) ? facilities.map((f) => String(f).trim()).filter(Boolean).slice(0, 6) : ["Workstations", "Meeting Rooms"];
      const branch = {
        id: `br_${Date.now()}`,
        name: name.trim().slice(0, 80),
        city: city.trim().slice(0, 50),
        address: (address || db.settings.address).trim().slice(0, 200),
        capacity: Math.max(1, Math.min(5e3, Number(capacity) || 40)),
        facilities: cleanFacilities.length > 0 ? cleanFacilities : ["Office Space"],
        isHeadquarters: false
      };
      db.branches.push(branch);
      saveDb(db);
      res.status(201).json({ branch });
    }
  );
  app2.delete(
    "/api/admin/branches/:id",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.branches.findIndex((b) => b.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Office branch not found." });
        return;
      }
      if (db.branches.length <= 1) {
        res.status(400).json({ error: "At least one office branch must remain active." });
        return;
      }
      db.branches.splice(idx, 1);
      saveDb(db);
      res.json({ ok: true });
    }
  );
  app2.delete(
    "/api/admin/holidays/:id",
    requireAuth,
    requireAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.holidays.findIndex((h) => h.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Holiday not found." });
        return;
      }
      db.holidays.splice(idx, 1);
      saveDb(db);
      res.json({ ok: true });
    }
  );
  app2.get("/api/recruitment", requireAuth, (req, res) => {
    const db = req.company;
    const role = req.currentUser.role;
    const isHrOrAdmin = role === "ADMIN" || role === "HR";
    res.json({
      jobs: [...db.jobs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      candidates: isHrOrAdmin ? [...db.candidates].sort((a, b) => b.appliedAt.localeCompare(a.appliedAt)) : []
    });
  });
  app2.post(
    "/api/recruitment/jobs",
    requireAuth,
    requireHrOrAdmin,
    (req, res) => {
      const db = req.company;
      const { title, department, location, employmentType, openings } = req.body;
      if (!title?.trim() || !department?.trim()) {
        res.status(400).json({ error: "Job title and department are required." });
        return;
      }
      const validType = employmentType === "CONTRACT" || employmentType === "INTERN" ? employmentType : "FULL_TIME";
      const job = {
        id: `job_${Date.now()}`,
        title: title.trim().slice(0, 100),
        department: department.trim().slice(0, 60),
        location: (location || db.settings.headquartersName).trim().slice(0, 100),
        employmentType: validType,
        openings: Math.max(1, Math.min(50, Number(openings) || 1)),
        status: "OPEN",
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.jobs.unshift(job);
      saveDb(db);
      res.status(201).json({ job });
    }
  );
  app2.patch(
    "/api/recruitment/jobs/:id",
    requireAuth,
    requireHrOrAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.jobs.findIndex((j) => j.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Job requisition not found." });
        return;
      }
      const { status } = req.body;
      if (status !== "OPEN" && status !== "CLOSED") {
        res.status(400).json({ error: "Valid job status required." });
        return;
      }
      db.jobs[idx] = { ...db.jobs[idx], status };
      saveDb(db);
      res.json({ job: db.jobs[idx] });
    }
  );
  app2.post(
    "/api/recruitment/candidates",
    requireAuth,
    requireHrOrAdmin,
    (req, res) => {
      const db = req.company;
      const { jobId, fullName, email, experienceYears, notes } = req.body;
      const job = db.jobs.find((j) => j.id === jobId);
      if (!job) {
        res.status(404).json({ error: "Selected job requisition not found." });
        return;
      }
      if (!fullName?.trim() || !email?.trim() || !WORK_EMAIL_REGEX.test(email.trim())) {
        res.status(400).json({ error: "Candidate name and a valid email address are required." });
        return;
      }
      const candidate = {
        id: `cand_${Date.now()}`,
        jobId: job.id,
        jobTitle: job.title,
        fullName: fullName.trim().slice(0, 80),
        email: email.trim().slice(0, 120),
        experienceYears: Math.max(0, Math.min(40, Number(experienceYears) || 0)),
        stage: "APPLIED",
        notes: typeof notes === "string" ? notes.trim().slice(0, 300) : "",
        appliedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.candidates.unshift(candidate);
      saveDb(db);
      res.status(201).json({ candidate });
    }
  );
  app2.patch(
    "/api/recruitment/candidates/:id",
    requireAuth,
    requireHrOrAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.candidates.findIndex((c) => c.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Candidate not found." });
        return;
      }
      const { stage, notes } = req.body;
      const validStages = [
        "APPLIED",
        "SCREENING",
        "INTERVIEW",
        "OFFER",
        "HIRED",
        "REJECTED"
      ];
      if (!stage || !validStages.includes(stage)) {
        res.status(400).json({ error: "Valid candidate pipeline stage required." });
        return;
      }
      db.candidates[idx] = {
        ...db.candidates[idx],
        stage,
        notes: typeof notes === "string" ? notes.trim().slice(0, 300) : db.candidates[idx].notes
      };
      saveDb(db);
      res.json({ candidate: db.candidates[idx] });
    }
  );
  app2.get("/api/expenses", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const canSeeAll = user.role === "ADMIN" || user.role === "HR";
    const items = canSeeAll ? db.expenses : db.expenses.filter((e) => e.employeeId === user.id);
    res.json({
      expenses: [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    });
  });
  app2.post("/api/expenses", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const { category, title, amount, expenseDate, notes } = req.body;
    const validCats = [
      "TRAVEL",
      "MEALS",
      "SOFTWARE",
      "EQUIPMENT",
      "OTHER"
    ];
    if (!category || !validCats.includes(category)) {
      res.status(400).json({ error: "Valid expense category is required." });
      return;
    }
    if (!title?.trim()) {
      res.status(400).json({ error: "Expense title is required." });
      return;
    }
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 5e5) {
      res.status(400).json({ error: "Expense amount must be a positive number." });
      return;
    }
    const dateVal = typeof expenseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(expenseDate) ? expenseDate : getLocalDateStr();
    const claim = {
      id: `exp_${Date.now()}`,
      employeeId: user.id,
      employeeName: user.fullName,
      employeeCode: user.employeeCode,
      department: user.department,
      category,
      title: title.trim().slice(0, 100),
      amount: Math.round(numericAmount),
      currency: user.salary.currency || "INR",
      expenseDate: dateVal,
      notes: typeof notes === "string" ? notes.trim().slice(0, 300) : "",
      status: "PENDING",
      reviewedBy: null,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.expenses.unshift(claim);
    saveDb(db);
    res.status(201).json({ expense: claim });
  });
  app2.patch(
    "/api/expenses/:id",
    requireAuth,
    requireHrOrAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.expenses.findIndex((e) => e.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Expense claim not found." });
        return;
      }
      const { status } = req.body;
      if (status !== "APPROVED" && status !== "REJECTED") {
        res.status(400).json({ error: "Status must be APPROVED or REJECTED." });
        return;
      }
      db.expenses[idx] = {
        ...db.expenses[idx],
        status,
        reviewedBy: req.currentUser.fullName
      };
      saveDb(db);
      res.json({ expense: db.expenses[idx] });
    }
  );
  app2.get("/api/performance", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const canSeeAll = user.role === "ADMIN" || user.role === "HR";
    const items = canSeeAll ? db.goals : db.goals.filter((g) => g.employeeId === user.id);
    res.json({
      goals: [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    });
  });
  app2.post("/api/performance", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const { employeeId, title, cycle } = req.body;
    if (!title?.trim()) {
      res.status(400).json({ error: "Goal or OKR title is required." });
      return;
    }
    const canAssign = user.role === "ADMIN" || user.role === "HR";
    const targetEmp = canAssign && employeeId ? db.employees.find((e) => e.id === employeeId && e.status === "ACTIVE") || user : user;
    const goal = {
      id: `goal_${Date.now()}`,
      employeeId: targetEmp.id,
      employeeName: targetEmp.fullName,
      employeeCode: targetEmp.employeeCode,
      department: targetEmp.department,
      title: title.trim().slice(0, 140),
      cycle: (cycle || `Q4 ${(/* @__PURE__ */ new Date()).getFullYear()}`).trim().slice(0, 30),
      progress: 0,
      status: "ON_TRACK",
      rating: null,
      managerFeedback: "",
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.goals.unshift(goal);
    saveDb(db);
    res.status(201).json({ goal });
  });
  app2.patch("/api/performance/:id", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const idx = db.goals.findIndex((g) => g.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Performance goal not found." });
      return;
    }
    const existing = db.goals[idx];
    const isHrOrAdmin = user.role === "ADMIN" || user.role === "HR";
    if (!isHrOrAdmin && existing.employeeId !== user.id) {
      res.status(403).json({ error: "Cannot modify another employee performance goal." });
      return;
    }
    const { progress, status, rating, managerFeedback } = req.body;
    const nextProgress = typeof progress === "number" && Number.isFinite(progress) ? Math.min(100, Math.max(0, Math.round(progress))) : existing.progress;
    const nextStatus = status === "ON_TRACK" || status === "AT_RISK" || status === "COMPLETED" ? status : nextProgress === 100 ? "COMPLETED" : existing.status;
    db.goals[idx] = {
      ...existing,
      progress: nextProgress,
      status: nextStatus,
      rating: isHrOrAdmin && typeof rating === "number" && rating >= 1 && rating <= 5 ? Math.round(rating) : existing.rating,
      managerFeedback: isHrOrAdmin && typeof managerFeedback === "string" ? managerFeedback.trim().slice(0, 300) : existing.managerFeedback,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    saveDb(db);
    res.json({ goal: db.goals[idx] });
  });
  app2.get("/api/engagement", requireAuth, (req, res) => {
    const db = req.company;
    res.json({
      kudos: [...db.kudos].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      polls: [...db.polls].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      announcements: db.announcements
    });
  });
  app2.post("/api/engagement/kudos", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const { toEmployeeId, badge, message } = req.body;
    const recipient = db.employees.find(
      (e) => e.id === toEmployeeId && e.status === "ACTIVE"
    );
    if (!recipient) {
      res.status(404).json({ error: "Selected colleague not found." });
      return;
    }
    if (!message?.trim() || message.trim().length < 4) {
      res.status(400).json({ error: "Please write a short appreciation note." });
      return;
    }
    const post = {
      id: `kudo_${Date.now()}`,
      fromEmployeeId: user.id,
      fromName: user.fullName,
      toEmployeeId: recipient.id,
      toName: recipient.fullName,
      badge: (badge || "Team Collaborator").trim().slice(0, 40),
      message: message.trim().slice(0, 300),
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.kudos.unshift(post);
    saveDb(db);
    res.status(201).json({ post });
  });
  app2.post(
    "/api/engagement/polls",
    requireAuth,
    requireHrOrAdmin,
    (req, res) => {
      const db = req.company;
      const { question, options } = req.body;
      const cleanOpts = Array.isArray(options) ? options.map((o) => String(o).trim()).filter(Boolean).slice(0, 5) : [];
      if (!question?.trim() || cleanOpts.length < 2) {
        res.status(400).json({ error: "Poll question and at least 2 options are required." });
        return;
      }
      const poll = {
        id: `poll_${Date.now()}`,
        question: question.trim().slice(0, 140),
        options: cleanOpts.map((label, idx) => ({
          id: `opt_${Date.now()}_${idx}`,
          label: label.slice(0, 60),
          votes: 0
        })),
        votedEmployeeIds: [],
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.polls.unshift(poll);
      saveDb(db);
      res.status(201).json({ poll });
    }
  );
  app2.post("/api/engagement/polls/:id/vote", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const idx = db.polls.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Poll not found." });
      return;
    }
    const poll = db.polls[idx];
    if (poll.votedEmployeeIds.includes(user.id)) {
      res.status(400).json({ error: "You have already voted in this poll." });
      return;
    }
    const { optionId } = req.body;
    const opt = poll.options.find((o) => o.id === optionId);
    if (!opt) {
      res.status(400).json({ error: "Selected poll option not found." });
      return;
    }
    opt.votes += 1;
    poll.votedEmployeeIds.push(user.id);
    saveDb(db);
    res.json({ poll });
  });
  app2.get("/api/assets", requireAuth, requireHrOrAdmin, (req, res) => {
    const db = req.company;
    res.json({ assets: db.assets });
  });
  app2.post(
    "/api/assets",
    requireAuth,
    requireHrOrAdmin,
    (req, res) => {
      const db = req.company;
      const { assetTag, name, category, serialNumber, assignedToId } = req.body;
      const validCats = [
        "LAPTOP",
        "MONITOR",
        "MOBILE",
        "ACCESS_CARD",
        "OTHER"
      ];
      if (!assetTag?.trim() || !name?.trim()) {
        res.status(400).json({ error: "Asset tag and device name are required." });
        return;
      }
      const assignee = assignedToId ? db.employees.find((e) => e.id === assignedToId && e.status === "ACTIVE") : void 0;
      const asset = {
        id: `ast_${Date.now()}`,
        assetTag: assetTag.trim().toUpperCase().slice(0, 30),
        name: name.trim().slice(0, 100),
        category: category && validCats.includes(category) ? category : "LAPTOP",
        serialNumber: (serialNumber || "SN-PENDING").trim().slice(0, 40),
        assignedToId: assignee ? assignee.id : null,
        assignedToName: assignee ? assignee.fullName : null,
        status: assignee ? "ASSIGNED" : "AVAILABLE",
        assignedDate: assignee ? getLocalDateStr() : null
      };
      db.assets.unshift(asset);
      saveDb(db);
      res.status(201).json({ asset });
    }
  );
  app2.patch(
    "/api/assets/:id",
    requireAuth,
    requireHrOrAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.assets.findIndex((a) => a.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Asset not found." });
        return;
      }
      const { assignedToId, status } = req.body;
      const assignee = assignedToId ? db.employees.find((e) => e.id === assignedToId && e.status === "ACTIVE") : void 0;
      let nextStatus = status || (assignee ? "ASSIGNED" : "AVAILABLE");
      if (nextStatus === "AVAILABLE" || nextStatus === "MAINTENANCE") {
        db.assets[idx] = {
          ...db.assets[idx],
          assignedToId: null,
          assignedToName: null,
          assignedDate: null,
          status: nextStatus
        };
      } else {
        db.assets[idx] = {
          ...db.assets[idx],
          assignedToId: assignee ? assignee.id : db.assets[idx].assignedToId,
          assignedToName: assignee ? assignee.fullName : db.assets[idx].assignedToName,
          assignedDate: assignee ? getLocalDateStr() : db.assets[idx].assignedDate,
          status: assignee || db.assets[idx].assignedToId ? "ASSIGNED" : "AVAILABLE"
        };
      }
      saveDb(db);
      res.json({ asset: db.assets[idx] });
    }
  );
  app2.get("/api/helpdesk", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const canSeeAll = user.role === "ADMIN" || user.role === "HR";
    const tickets = canSeeAll ? db.tickets : db.tickets.filter((t) => t.employeeId === user.id);
    res.json({
      tickets: [...tickets].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    });
  });
  app2.post("/api/helpdesk", requireAuth, (req, res) => {
    const db = req.company;
    const user = req.currentUser;
    const { category, priority, subject, description } = req.body;
    const validCats = [
      "IT_SUPPORT",
      "PAYROLL",
      "HR_POLICY",
      "FACILITIES"
    ];
    if (!subject?.trim() || !description?.trim()) {
      res.status(400).json({ error: "Ticket subject and description are required." });
      return;
    }
    const ticket = {
      id: `tkt_${Date.now()}`,
      ticketCode: `HD-${1050 + db.tickets.length}`,
      employeeId: user.id,
      employeeName: user.fullName,
      employeeCode: user.employeeCode,
      category: category && validCats.includes(category) ? category : "IT_SUPPORT",
      priority: priority === "LOW" || priority === "HIGH" ? priority : "MEDIUM",
      subject: subject.trim().slice(0, 120),
      description: description.trim().slice(0, 500),
      status: "OPEN",
      resolutionNote: "",
      assignedTo: category === "PAYROLL" || category === "HR_POLICY" ? "People Operations Desk" : "IT & Facilities Desk",
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    db.tickets.unshift(ticket);
    saveDb(db);
    res.status(201).json({ ticket });
  });
  app2.patch(
    "/api/helpdesk/:id",
    requireAuth,
    requireHrOrAdmin,
    (req, res) => {
      const db = req.company;
      const idx = db.tickets.findIndex((t) => t.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: "Helpdesk ticket not found." });
        return;
      }
      const { status, resolutionNote } = req.body;
      if (status !== "OPEN" && status !== "IN_PROGRESS" && status !== "RESOLVED") {
        res.status(400).json({ error: "Valid ticket status required." });
        return;
      }
      db.tickets[idx] = {
        ...db.tickets[idx],
        status,
        resolutionNote: typeof resolutionNote === "string" ? resolutionNote.trim().slice(0, 300) : db.tickets[idx].resolutionNote
      };
      saveDb(db);
      res.json({ ticket: db.tickets[idx] });
    }
  );
  app2.use("/api", (_req, res) => {
    res.status(404).json({
      error: "API route not found."
    });
  });
  return app2;
}

// server/vercel-entry.ts
var app = createApiApp();
var vercel_entry_default = app;
export {
  vercel_entry_default as default
};
