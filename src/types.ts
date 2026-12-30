export type Role = 'ADMIN' | 'HR' | 'EMPLOYEE';

export type WorkMode = 'ONSITE' | 'HYBRID' | 'WFH';

export type AttendanceStatus =
  | 'PRESENT'
  | 'LATE'
  | 'ABSENT'
  | 'WFH'
  | 'LEAVE'
  | 'HOLIDAY'
  | 'WEEKEND';

export type RequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type LeaveType = 'CASUAL' | 'SICK' | 'EARNED' | 'UNPAID';

export type TodayPresenceStatus =
  | 'IN_OFFICE'
  | 'WFH'
  | 'ON_LEAVE'
  | 'CHECKED_OUT'
  | 'NOT_IN_YET';

export type Gender = 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';

export type TaxRegime = 'NEW' | 'OLD';

export type TaxSeniority = 'GENERAL' | 'SENIOR' | 'SUPER_SENIOR';

export interface MonthlyAttendanceOverride {
  totalWorkingDays?: number;
  lopDays?: number;
}

export interface TaxProfile {
  taxRegime?: TaxRegime;
  seniority?: TaxSeniority;
  tdsMode?: 'AUTO' | 'MANUAL';
  annualBonusOrArrears?: number;
  perquisites17_2?: number;
  profitsInLieu17_3?: number;
  otherEmployerSalary1_e?: number;
  otherEmployerTdsPaid?: number;
  sec10_5_lta?: number;
  sec10_10_gratuity?: number;
  sec10_10A_pension?: number;
  sec10_10AA_leaveEncashment?: number;
  sec10_13A_hra?: number;
  sec10_other?: number;
  sec19_entertainmentAllowance?: number;
  sec19_professionalTax?: number | null;
  otherIncomeHouseProperty7_a?: number;
  otherIncomeOtherSources7_b?: number;
  chap6A_123_licPfPpf?: number;
  chap6A_123_pensionFund?: number;
  chap6A_124_npsTaxpayer?: number;
  chap6A_124_npsNotified1B?: number;
  chap6A_124_npsEmployer?: number;
  chap6A_126_healthInsurance?: number;
  chap6A_129_higherEduLoan?: number;
  chap6A_133_donationsGross?: number;
  chap6A_133_donationsQualifying?: number;
  chap6A_133_donationsDeductible?: number;
  chap6A_153_savingsInterest?: number;
  chap6A_otherProvision?: number;
  reliefSec89?: number;
  monthlyTdsOverrides?: Record<string, number>;
  monthlyAttendanceOverrides?: Record<string, MonthlyAttendanceOverride>;
}

export interface SalaryStructure {
  basic: number;
  hra: number;
  medicalAllowance?: number;
  conveyance: number;
  specialAllowance: number;
  overtimeAllowance?: number;
  internetAllowance?: number;
  pfDeduction: number;
  professionalTax: number;
  tds: number;
  medicalInsuranceDeduction?: number;
  otherDeduction?: number;
  otherDeductionNote?: string;
  bankName: string;
  accountHolderName?: string;
  accountNumber?: string;
  accountLast4: string;
  ifscCode?: string;
  bankBranch?: string;
  accountType?: 'SALARY' | 'SAVINGS' | 'CURRENT';
  upiId?: string;
  panMasked: string;
  uanNumber: string;
  currency: string;
  taxProfile?: TaxProfile;
}

export interface LeaveAllocation {
  casualTotal: number;
  sickTotal: number;
  earnedTotal: number;
}

export interface LevelLeavePolicy {
  level: string;
  casualTotal: number;
  sickTotal: number;
  earnedTotal: number;
}

export interface PublicEmployee {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  department: string;
  level?: string;
  designation: string;
  role: Role;
  reportingManagerId: string | null;
  reportingManagerName: string;
  officeBranch: string;
  joiningDate: string;
  avatarUrl: string;
  gender?: Gender;
  workMode: WorkMode;
  isWfhExempt: boolean;
  shiftName: string;
  shiftStartTime: string;
  shiftEndTime: string;
  status: 'ACTIVE' | 'INACTIVE';
  todayStatus: TodayPresenceStatus;
  loginEnabled: boolean;
}

export interface PrivateEmployee extends PublicEmployee {
  personalEmail: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  bloodGroup: string;
  nationality?: string;
  address: string;
  panNumber?: string;
  aadhaarNumber?: string;
  salary?: SalaryStructure;
  leaveOverride?: LeaveAllocation | null;
  editedSharedFields?: string[];
}

export interface OfficeSettings {
  companyCode?: string;
  companyName: string;
  logoUrl?: string;
  tagline: string;
  legalName?: string;
  companyType?: string;
  industry?: string;
  foundedYear?: string;
  website?: string;
  supportEmail?: string;
  contactPhone?: string;
  cinNumber?: string;
  gstNumber?: string;
  companyPanNumber?: string;
  tanNumber?: string;
  aboutCompany?: string;
  headquartersName: string;
  address: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  shiftStartTime: string;
  lateCutoffTime: string;
  shiftEndTime: string;
  workingDays: number[];
}

export interface CompanySummary {
  id: string;
  companyCode: string;
  companyName: string;
  headquartersName: string;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  date: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  status: AttendanceStatus;
  checkInLat: number | null;
  checkInLng: number | null;
  distanceMeters: number | null;
  isWfh: boolean;
  lateMinutes: number;
  workHours: number;
  notes: string;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  department: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  isHalfDay: boolean;
  reason: string;
  status: RequestStatus;
  reviewedBy: string | null;
  reviewNote: string;
  createdAt: string;
}

export interface WfhRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  department: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: RequestStatus;
  reviewedBy: string | null;
  reviewNote: string;
  createdAt: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  headEmployeeId: string | null;
  headName: string;
  level: string;
  wing?: string;
  floorZone: string;
  description: string;
}

export interface OfficeBranch {
  id: string;
  name: string;
  city: string;
  address: string;
  capacity: number;
  facilities: string[];
  isHeadquarters: boolean;
}

export interface Holiday {
  id: string;
  date: string;
  name: string;
  type: 'NATIONAL' | 'COMPANY' | 'OPTIONAL';
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  category: 'POLICY' | 'EVENT' | 'PAYROLL' | 'GENERAL';
  authorName: string;
  createdAt: string;
}

export interface LeaveBalance {
  casualTotal: number;
  casualUsed: number;
  sickTotal: number;
  sickUsed: number;
  earnedTotal: number;
  earnedUsed: number;
  wfhUsedThisMonth: number;
  appliedLevel?: string;
}

export interface BootstrapStatus {
  needsAdminSetup: boolean;
  hasEnvAdminPasscode: boolean;
  smtpConfigured?: boolean;
  companyName: string;
  headquartersName: string;
  companies: CompanySummary[];
}

export type CandidateStage =
  | 'APPLIED'
  | 'SCREENING'
  | 'INTERVIEW'
  | 'OFFER'
  | 'HIRED'
  | 'REJECTED';

export interface JobOpening {
  id: string;
  title: string;
  department: string;
  location: string;
  employmentType: 'FULL_TIME' | 'CONTRACT' | 'INTERN';
  openings: number;
  status: 'OPEN' | 'CLOSED';
  createdAt: string;
}

export interface Candidate {
  id: string;
  jobId: string;
  jobTitle: string;
  fullName: string;
  email: string;
  experienceYears: number;
  stage: CandidateStage;
  notes: string;
  appliedAt: string;
}

export type ExpenseCategory = 'TRAVEL' | 'MEALS' | 'SOFTWARE' | 'EQUIPMENT' | 'OTHER';

export interface ExpenseClaim {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  department: string;
  category: ExpenseCategory;
  title: string;
  amount: number;
  currency: string;
  expenseDate: string;
  notes: string;
  status: RequestStatus;
  reviewedBy: string | null;
  createdAt: string;
}

export interface PerformanceGoal {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  department: string;
  title: string;
  cycle: string;
  progress: number;
  status: 'ON_TRACK' | 'AT_RISK' | 'COMPLETED';
  rating: number | null;
  managerFeedback: string;
  updatedAt: string;
}

export interface RecognitionPost {
  id: string;
  fromEmployeeId: string;
  fromName: string;
  toEmployeeId: string;
  toName: string;
  badge: string;
  message: string;
  createdAt: string;
}

export interface EngagementPoll {
  id: string;
  question: string;
  options: { id: string; label: string; votes: number }[];
  votedEmployeeIds: string[];
  createdAt: string;
}

export type AssetCategory = 'LAPTOP' | 'MONITOR' | 'MOBILE' | 'ACCESS_CARD' | 'OTHER';

export interface CompanyAsset {
  id: string;
  assetTag: string;
  name: string;
  category: AssetCategory;
  serialNumber: string;
  assignedToId: string | null;
  assignedToName: string | null;
  status: 'ASSIGNED' | 'AVAILABLE' | 'MAINTENANCE';
  assignedDate: string | null;
}

export type TicketCategory = 'IT_SUPPORT' | 'PAYROLL' | 'HR_POLICY' | 'FACILITIES';

export interface HelpdeskTicket {
  id: string;
  ticketCode: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  category: TicketCategory;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  subject: string;
  description: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  resolutionNote: string;
  assignedTo: string;
  createdAt: string;
}

export interface PortalRegistrationConfirmation {
  id: string;
  employeeId: string;
  employeeCode: string;
  fullName: string;
  recipientEmail: string;
  companyName: string;
  companyCode: string;
  joiningDate: string;
  subject: string;
  deliveryMode: 'SMTP' | 'PORTAL_CONFIRMATION';
  status: 'SENT' | 'CONFIRMED_IN_PORTAL';
  portalUrl: string;
  sentAt: string;
  messageId?: string;
}
