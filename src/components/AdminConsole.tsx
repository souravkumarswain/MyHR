import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Calculator,
  Calendar,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  KeyRound,
  MailCheck,
  MapPin,
  Megaphone,
  Navigation,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  Announcement,
  Department,
  Gender,
  Holiday,
  LevelLeavePolicy,
  OfficeBranch,
  OfficeSettings,
  PortalRegistrationConfirmation,
  PrivateEmployee,
  PublicEmployee,
  Role,
  TaxRegime,
  WorkMode,
} from '../types';
import { apiFetch, formatCurrency } from '../lib/api';
import {
  getSafeCompanyLogoSrc,
  readCompanyLogoFileAsDataUrl,
} from '../lib/companyLogo';
import { computePayrollAndTaxStatement } from '../lib/payrollTaxEngine';
import { AdminTaxPayrollModal } from './AdminTaxPayrollModal';
import { BankNameCombobox } from './BankNameCombobox';
import {
  EmployeeAvatar,
  getGenderEmojiPlaceholder,
  isEmojiPlaceholder,
  readAvatarFileAsDataUrl,
} from './EmployeeAvatar';

interface AdminConsoleProps {
  token: string;
  currentUserId: string;
  employees: PublicEmployee[];
  departments: Department[];
  levelLeavePolicies: LevelLeavePolicy[];
  branches: OfficeBranch[];
  holidays: Holiday[];
  announcements: Announcement[];
  settings: OfficeSettings;
  initialFocusSection?: string;
  onRefresh: () => void;
}

const WEEKDAY_OPTIONS = [
  { day: 1, short: 'Mon' },
  { day: 2, short: 'Tue' },
  { day: 3, short: 'Wed' },
  { day: 4, short: 'Thu' },
  { day: 5, short: 'Fri' },
  { day: 6, short: 'Sat' },
  { day: 0, short: 'Sun' },
];

export const AdminConsole: React.FC<AdminConsoleProps> = ({
  token,
  currentUserId,
  employees,
  departments,
  levelLeavePolicies,
  branches,
  holidays,
  announcements,
  settings,
  initialFocusSection,
  onRefresh,
}) => {
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const companyDetailsSectionRef = useRef<HTMLFormElement | null>(null);

  // Company Details & Corporate Profile Form
  const [companyName, setCompanyName] = useState(settings.companyName);
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || '');
  const [tagline, setTagline] = useState(settings.tagline || '');
  const [legalName, setLegalName] = useState(settings.legalName || '');
  const [companyType, setCompanyType] = useState(settings.companyType || 'Private Limited');
  const [industry, setIndustry] = useState(settings.industry || '');
  const [foundedYear, setFoundedYear] = useState(settings.foundedYear || '');
  const [website, setWebsite] = useState(settings.website || '');
  const [supportEmail, setSupportEmail] = useState(settings.supportEmail || '');
  const [contactPhone, setContactPhone] = useState(settings.contactPhone || '');
  const [cinNumber, setCinNumber] = useState(settings.cinNumber || '');
  const [gstNumber, setGstNumber] = useState(settings.gstNumber || '');
  const [companyPanNumber, setCompanyPanNumber] = useState(settings.companyPanNumber || '');
  const [tanNumber, setTanNumber] = useState(settings.tanNumber || '');
  const [aboutCompany, setAboutCompany] = useState(settings.aboutCompany || '');
  const [savingCompanyDetails, setSavingCompanyDetails] = useState(false);

  // Office Geofence & Shift Form
  const [hqName, setHqName] = useState(settings.headquartersName);
  const [hqAddress, setHqAddress] = useState(settings.address);
  const [lat, setLat] = useState(String(settings.latitude));
  const [lng, setLng] = useState(String(settings.longitude));
  const [radiusMeters, setRadiusMeters] = useState(settings.radiusMeters);
  const [shiftStart, setShiftStart] = useState(settings.shiftStartTime);
  const [lateCutoff, setLateCutoff] = useState(settings.lateCutoffTime);
  const [shiftEnd, setShiftEnd] = useState(settings.shiftEndTime);
  const [workingDays, setWorkingDays] = useState<number[]>(
    Array.isArray(settings.workingDays) && settings.workingDays.length > 0
      ? settings.workingDays
      : [1, 2, 3, 4, 5]
  );

  useEffect(() => {
    setCompanyName(settings.companyName);
    setLogoUrl(settings.logoUrl || '');
    setTagline(settings.tagline || '');
    setLegalName(settings.legalName || '');
    setCompanyType(settings.companyType || 'Private Limited');
    setIndustry(settings.industry || '');
    setFoundedYear(settings.foundedYear || '');
    setWebsite(settings.website || '');
    setSupportEmail(settings.supportEmail || '');
    setContactPhone(settings.contactPhone || '');
    setCinNumber(settings.cinNumber || '');
    setGstNumber(settings.gstNumber || '');
    setCompanyPanNumber(settings.companyPanNumber || '');
    setTanNumber(settings.tanNumber || '');
    setAboutCompany(settings.aboutCompany || '');
    setHqName(settings.headquartersName);
    setHqAddress(settings.address);
    setLat(String(settings.latitude));
    setLng(String(settings.longitude));
    setRadiusMeters(settings.radiusMeters);
    setShiftStart(settings.shiftStartTime);
    setLateCutoff(settings.lateCutoffTime);
    setShiftEnd(settings.shiftEndTime);
    setWorkingDays(
      Array.isArray(settings.workingDays) && settings.workingDays.length > 0
        ? settings.workingDays
        : [1, 2, 3, 4, 5]
    );
  }, [settings]);

  useEffect(() => {
    if (initialFocusSection === 'company' && companyDetailsSectionRef.current) {
      companyDetailsSectionRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
  }, [initialFocusSection]);

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const AADHAAR_REGEX = /^\d{12}$/;
const UAN_REGEX = /^\d{12}$/;
const WORK_EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

interface VerifyFieldsResponse {
  employeeCode?: { valid: boolean; message: string };
  pan: { valid: boolean; message: string };
  aadhaar: { valid: boolean; message: string };
  uan: { valid: boolean; message: string };
  workEmail: {
    valid: boolean;
    mxVerified: boolean;
    mxHost?: string;
    message: string;
  };
  allVerified: boolean;
}

  // Add Employee Modal (2-step: Form -> Salary Overview)
  const [showAddModal, setShowAddModal] = useState(false);
  const [addModalStep, setAddModalStep] = useState<'form' | 'overview'>('form');
  const [addModalError, setAddModalError] = useState('');
  const [savingNewEmp, setSavingNewEmp] = useState(false);
  const [verifyingFields, setVerifyingFields] = useState(false);
  const [fieldVerification, setFieldVerification] =
    useState<VerifyFieldsResponse | null>(null);
  const [lastConfirmation, setLastConfirmation] =
    useState<PortalRegistrationConfirmation | null>(null);
  const [showNewEmpPwd, setShowNewEmpPwd] = useState(false);
const getTodayIsoLocal = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

  const [newEmp, setNewEmp] = useState({
    employeeCode: '',
    fullName: '',
    email: '',
    phone: '+91 98000 12345',
    joiningDate: getTodayIsoLocal(),
    gender: 'MALE' as Gender,
    nationality: '',
    avatarUrl: '',
    panNumber: '',
    aadhaarNumber: '',
    uanNumber: '',
    department: departments[0]?.name || 'Engineering',
    level: '',
    designation: '',
    role: 'EMPLOYEE' as Role,
    workMode: 'ONSITE' as WorkMode,
    isWfhExempt: false,
    password: '',
    bankName: '',
    accountHolderName: '',
    accountNumber: '',
    ifscCode: '',
    bankBranch: '',
    accountType: 'SALARY' as 'SALARY' | 'SAVINGS' | 'CURRENT',
    upiId: '',
    basic: 55000,
    hra: 22000,
    medicalAllowance: 1500,
    conveyance: 2500,
    specialAllowance: 18000,
    overtimeAllowance: 0,
    internetAllowance: 1000,
    pfDeduction: 6600,
    professionalTax: 200,
    tds: 0,
    taxRegime: 'NEW' as TaxRegime,
    tdsMode: 'AUTO' as 'AUTO' | 'MANUAL',
    medicalInsuranceDeduction: 1200,
    otherDeduction: 0,
    otherDeductionNote: '',
  });

  // Edit Employee Profile Modal (Admin-only)
  const [editingEmp, setEditingEmp] = useState<PrivateEmployee | null>(null);
  // Dedicated Accountant / Admin Tax & Payslip Workspace Modal
  const [taxPayrollEmp, setTaxPayrollEmp] = useState<PrivateEmployee | null>(null);

  // Password Reset Modal & Revealed Passwords Cache (Admin-only)
  const [pwdTarget, setPwdTarget] = useState<PublicEmployee | null>(null);
  const [newPwd, setNewPwd] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(false);
  const [revealedPasswords, setRevealedPasswords] = useState<
    Record<string, { visible: boolean; password: string | null; loading?: boolean }>
  >({});

  // Remove Employee Confirmation Modal
  const [removeTarget, setRemoveTarget] = useState<PublicEmployee | null>(null);
  const [removingEmp, setRemovingEmp] = useState(false);

  // Announcement Form
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');

  // Department Add & Edit Forms (Level mandatory, Wing optional)
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptLevel, setDeptLevel] = useState('');
  const [deptWing, setDeptWing] = useState('');
  const [editingDept, setEditingDept] = useState<{
    id: string;
    name: string;
    code: string;
    level: string;
    wing: string;
    description: string;
  } | null>(null);

  // Level-based Leave Policies Form & Inline Edits
  const [policyEdits, setPolicyEdits] = useState<
    Record<string, { casualTotal: string; sickTotal: string; earnedTotal: string }>
  >({});
  const [newPolicyLevel, setNewPolicyLevel] = useState('');
  const [newPolicyCasual, setNewPolicyCasual] = useState('12');
  const [newPolicySick, setNewPolicySick] = useState('8');
  const [newPolicyEarned, setNewPolicyEarned] = useState('15');

  // Branch Form
  const [branchName, setBranchName] = useState('');
  const [branchCity, setBranchCity] = useState('');
  const [branchAddress, setBranchAddress] = useState('');
  const [branchCapacity, setBranchCapacity] = useState(50);

  // Holiday Form
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayName, setHolidayName] = useState('');
  const [holidayType, setHolidayType] = useState<'NATIONAL' | 'COMPANY' | 'OPTIONAL'>(
    'COMPANY'
  );

  const handleUseCurrentGpsForHq = () => {
    if (!navigator.geolocation) {
      setFeedback({ type: 'err', text: 'Geolocation unavailable in browser.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setFeedback({
          type: 'ok',
          text: 'Loaded your current GPS coordinates into HQ settings. Click Save Office Settings to apply.',
        });
      },
      () => {
        setFeedback({
          type: 'err',
          text: 'Could not read current location from browser.',
        });
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSaveCompanyDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) {
      setFeedback({ type: 'err', text: 'Company display name is required.' });
      return;
    }
    setFeedback(null);
    setSavingCompanyDetails(true);
    try {
      await apiFetch('/api/admin/settings', token, {
        method: 'PUT',
        body: JSON.stringify({
          companyName,
          logoUrl,
          tagline,
          legalName,
          companyType,
          industry,
          foundedYear,
          website,
          supportEmail,
          contactPhone,
          cinNumber,
          gstNumber,
          companyPanNumber,
          tanNumber,
          aboutCompany,
        }),
      });
      setFeedback({
        type: 'ok',
        text: 'Company details updated and published to the employee Company Details tab.',
      });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save company details.',
      });
    } finally {
      setSavingCompanyDetails(false);
    }
  };

  const toggleWorkingDay = (day: number) => {
    setWorkingDays((prev) => {
      if (prev.includes(day)) {
        if (prev.length <= 1) return prev;
        return prev.filter((d) => d !== day);
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/admin/settings', token, {
        method: 'PUT',
        body: JSON.stringify({
          companyName,
          headquartersName: hqName,
          address: hqAddress,
          latitude: Number(lat),
          longitude: Number(lng),
          radiusMeters: Number(radiusMeters),
          shiftStartTime: shiftStart,
          lateCutoffTime: lateCutoff,
          shiftEndTime: shiftEnd,
          workingDays,
        }),
      });
      setFeedback({
        type: 'ok',
        text: `Office geofence (${radiusMeters}m) and shift policy updated.`,
      });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    }
  };

  const newEmpGross =
    Number(newEmp.basic || 0) +
    Number(newEmp.hra || 0) +
    Number(newEmp.medicalAllowance || 0) +
    Number(newEmp.conveyance || 0) +
    Number(newEmp.specialAllowance || 0) +
    Number(newEmp.overtimeAllowance || 0) +
    Number(newEmp.internetAllowance || 0);

  const nowForPreview = new Date();
  const previewSlipMonth = `${nowForPreview.getFullYear()}-${String(
    nowForPreview.getMonth() + 1
  ).padStart(2, '0')}`;
  const newEmpTaxPreview = computePayrollAndTaxStatement({
    employee: {
      id: 'preview-new-employee',
      joiningDate: newEmp.joiningDate || getTodayIsoLocal(),
      salary: {
        basic: Number(newEmp.basic || 0),
        hra: Number(newEmp.hra || 0),
        medicalAllowance: Number(newEmp.medicalAllowance || 0),
        conveyance: Number(newEmp.conveyance || 0),
        specialAllowance: Number(newEmp.specialAllowance || 0),
        overtimeAllowance: Number(newEmp.overtimeAllowance || 0),
        internetAllowance: Number(newEmp.internetAllowance || 0),
        pfDeduction: Number(newEmp.pfDeduction || 0),
        professionalTax: Number(newEmp.professionalTax || 0),
        tds: Number(newEmp.tds || 0),
        medicalInsuranceDeduction: Number(newEmp.medicalInsuranceDeduction || 0),
        otherDeduction: Number(newEmp.otherDeduction || 0),
        bankName: newEmp.bankName || '',
        accountLast4: newEmp.accountNumber.replace(/\s+/g, '').slice(-4),
        panMasked: newEmp.panNumber || '',
        uanNumber: newEmp.uanNumber || '',
        currency: 'INR',
        taxProfile: {
          taxRegime: newEmp.taxRegime,
          tdsMode: newEmp.tdsMode,
        },
      },
    },
    slipMonth: previewSlipMonth,
  });
  const effectiveNewEmpTds =
    newEmp.tdsMode === 'AUTO'
      ? newEmpTaxPreview?.payslip.tds ?? 0
      : Number(newEmp.tds || 0);

  const newEmpDeductions =
    Number(newEmp.pfDeduction || 0) +
    Number(newEmp.professionalTax || 0) +
    effectiveNewEmpTds +
    Number(newEmp.medicalInsuranceDeduction || 0) +
    Number(newEmp.otherDeduction || 0);

  const newEmpNet = newEmpGross - newEmpDeductions;

  const cleanNewEmpCode = newEmp.employeeCode.trim().toUpperCase();
  const duplicateEmployeeMatch = cleanNewEmpCode
    ? employees.find(
        (emp) => emp.employeeCode.trim().toUpperCase() === cleanNewEmpCode
      )
    : undefined;

  const runServerVerification = async (): Promise<VerifyFieldsResponse | null> => {
    setVerifyingFields(true);
    try {
      const result = await apiFetch<VerifyFieldsResponse>(
        '/api/admin/employees/verify-fields',
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            employeeCode: newEmp.employeeCode.trim().toUpperCase(),
            panNumber: newEmp.panNumber.trim().toUpperCase(),
            aadhaarNumber: newEmp.aadhaarNumber.trim(),
            uanNumber: newEmp.uanNumber.trim(),
            email: newEmp.email.trim(),
          }),
        }
      );
      setFieldVerification(result);
      return result;
    } catch (err) {
      setAddModalError(
        err instanceof Error ? err.message : 'Verification request failed.'
      );
      return null;
    } finally {
      setVerifyingFields(false);
    }
  };

  const handleReviewNewEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddModalError('');
    const cleanCode = newEmp.employeeCode.trim().toUpperCase();
    const cleanEmail = newEmp.email.trim();
    const cleanPan = newEmp.panNumber.trim().toUpperCase();
    const cleanAadhaar = newEmp.aadhaarNumber.trim();
    const cleanUan = newEmp.uanNumber.trim();

    if (!cleanCode) {
      setAddModalError('Employee ID is mandatory.');
      return;
    }
    const existingWithCode = employees.find(
      (emp) => emp.employeeCode.trim().toUpperCase() === cleanCode
    );
    if (existingWithCode) {
      setAddModalError(
        `Duplicate Employee ID: "${cleanCode}" is already assigned to ${existingWithCode.fullName}.`
      );
      return;
    }
    if (!cleanEmail || !WORK_EMAIL_REGEX.test(cleanEmail)) {
      setAddModalError('Valid Work Email is mandatory (e.g. name@company.com).');
      return;
    }
    if (!cleanPan || !PAN_REGEX.test(cleanPan)) {
      setAddModalError(
        'PAN Number must follow the fixed format: 5 letters, 4 digits, 1 letter (e.g. ABCDE1234F).'
      );
      return;
    }
    if (!cleanAadhaar || !AADHAAR_REGEX.test(cleanAadhaar)) {
      setAddModalError('Aadhaar Number must be verified and strictly 12 digits only.');
      return;
    }
    if (!cleanUan || !UAN_REGEX.test(cleanUan)) {
      setAddModalError(
        'UAN Number must be verified and strictly 12 digits (e.g. 100948271102).'
      );
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newEmp.joiningDate)) {
      setAddModalError('Please enter a valid Date of Joining (DOJ).');
      return;
    }
    const cleanPwd = newEmp.password.trim();
    if (cleanPwd.length < 8 || cleanPwd.length > 128) {
      setAddModalError('Initial password must be 8–128 characters.');
      return;
    }
    if (!/[A-Za-z]/.test(cleanPwd) || !/[0-9]/.test(cleanPwd)) {
      setAddModalError('Initial password must include at least one letter and one number.');
      return;
    }

    const verified = await runServerVerification();
    if (!verified) return;
    if (!verified.allVerified) {
      const firstError =
        (verified.employeeCode &&
          !verified.employeeCode.valid &&
          verified.employeeCode.message) ||
        (!verified.workEmail.valid && verified.workEmail.message) ||
        (!verified.pan.valid && verified.pan.message) ||
        (!verified.aadhaar.valid && verified.aadhaar.message) ||
        (!verified.uan.valid && verified.uan.message) ||
        'Please resolve verification errors before continuing.';
      setAddModalError(firstError);
      return;
    }
    setAddModalStep('overview');
  };

  const handleCreateEmployee = async () => {
    setFeedback(null);
    setAddModalError('');
    setSavingNewEmp(true);
    try {
      const created = await apiFetch<{
        employee: PrivateEmployee;
        registrationConfirmation?: PortalRegistrationConfirmation;
      }>('/api/admin/employees', token, {
        method: 'POST',
        body: JSON.stringify({
          employeeCode: newEmp.employeeCode.trim().toUpperCase(),
          fullName: newEmp.fullName,
          email: newEmp.email.trim(),
          phone: newEmp.phone,
          joiningDate: newEmp.joiningDate,
          gender: newEmp.gender,
          nationality: newEmp.nationality.trim(),
          avatarUrl:
            newEmp.avatarUrl || getGenderEmojiPlaceholder(newEmp.gender),
          panNumber: newEmp.panNumber.trim().toUpperCase(),
          aadhaarNumber: newEmp.aadhaarNumber.trim(),
          department: newEmp.department,
          ...(newEmp.level.trim() ? { level: newEmp.level.trim() } : {}),
          designation: newEmp.designation,
          role: newEmp.role,
          workMode: newEmp.workMode,
          isWfhExempt: newEmp.isWfhExempt,
          password: newEmp.password,
          salary: {
            basic: Number(newEmp.basic) || 0,
            hra: Number(newEmp.hra) || 0,
            medicalAllowance: Number(newEmp.medicalAllowance) || 0,
            conveyance: Number(newEmp.conveyance) || 0,
            specialAllowance: Number(newEmp.specialAllowance) || 0,
            overtimeAllowance: Number(newEmp.overtimeAllowance) || 0,
            internetAllowance: Number(newEmp.internetAllowance) || 0,
            pfDeduction: Number(newEmp.pfDeduction) || 0,
            professionalTax: Number(newEmp.professionalTax) || 0,
            tds: effectiveNewEmpTds,
            medicalInsuranceDeduction: Number(newEmp.medicalInsuranceDeduction) || 0,
            otherDeduction: Number(newEmp.otherDeduction) || 0,
            otherDeductionNote: newEmp.otherDeductionNote.trim(),
            uanNumber: newEmp.uanNumber.trim(),
            bankName: newEmp.bankName.trim(),
            accountHolderName:
              newEmp.accountHolderName.trim() || newEmp.fullName.trim(),
            accountNumber: newEmp.accountNumber.replace(/\s+/g, '').trim(),
            ifscCode: newEmp.ifscCode.trim().toUpperCase(),
            bankBranch: newEmp.bankBranch.trim(),
            accountType: newEmp.accountType,
            upiId: newEmp.upiId.trim(),
            taxProfile: {
              taxRegime: newEmp.taxRegime,
              tdsMode: newEmp.tdsMode,
            },
          },
        }),
      });
      setLastConfirmation(created.registrationConfirmation ?? null);
      setShowAddModal(false);
      setAddModalStep('form');
      setFieldVerification(null);
      setShowNewEmpPwd(false);
      setNewEmp({
        ...newEmp,
        employeeCode: '',
        fullName: '',
        email: '',
        joiningDate: getTodayIsoLocal(),
        gender: 'MALE',
        nationality: '',
        avatarUrl: '',
        panNumber: '',
        aadhaarNumber: '',
        uanNumber: '',
        level: '',
        designation: '',
        password: '',
        bankName: '',
        accountHolderName: '',
        accountNumber: '',
        ifscCode: '',
        bankBranch: '',
        accountType: 'SALARY',
        upiId: '',
        overtimeAllowance: 0,
        tds: 0,
        taxRegime: 'NEW',
        tdsMode: 'AUTO',
        otherDeduction: 0,
        otherDeductionNote: '',
      });
      setFeedback({
        type: 'ok',
        text: `New employee onboarded to ${settings.companyName}. Company portal registration confirmation dispatched for ${created.employee.email}.`,
      });
      onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not add employee.';
      setAddModalError(msg);
      setFeedback({ type: 'err', text: msg });
    } finally {
      setSavingNewEmp(false);
    }
  };

  const openEditEmployee = async (empId: string) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ employee: PrivateEmployee }>(
        `/api/employees/${empId}`,
        token
      );
      setEditingEmp(res.employee);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not load employee.',
      });
    }
  };

  const openTaxPayrollModal = async (empId: string) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ employee: PrivateEmployee }>(
        `/api/employees/${empId}`,
        token
      );
      setTaxPayrollEmp(res.employee);
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Could not load employee tax and payroll details.',
      });
    }
  };

  const handleSaveEditEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmp) return;
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/employees/${editingEmp.id}`, token, {
        method: 'PUT',
        body: JSON.stringify(editingEmp),
      });
      setFeedback({
        type: 'ok',
        text: `Updated profile for ${editingEmp.fullName} (${editingEmp.employeeCode}).`,
      });
      setEditingEmp(null);
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Update failed.',
      });
    }
  };

  const handleToggleRevealPassword = async (emp: PublicEmployee) => {
    const current = revealedPasswords[emp.id];
    if (current?.visible) {
      setRevealedPasswords((prev) => ({
        ...prev,
        [emp.id]: { ...prev[emp.id], visible: false },
      }));
      return;
    }
    setRevealedPasswords((prev) => ({
      ...prev,
      [emp.id]: { visible: true, password: current?.password ?? null, loading: true },
    }));
    try {
      const res = await apiFetch<{ employeeCode: string; password: string | null }>(
        `/api/admin/employees/${emp.id}/password`,
        token
      );
      setRevealedPasswords((prev) => ({
        ...prev,
        [emp.id]: { visible: true, password: res.password, loading: false },
      }));
    } catch (err) {
      setRevealedPasswords((prev) => ({
        ...prev,
        [emp.id]: { visible: false, password: null, loading: false },
      }));
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not retrieve employee password.',
      });
    }
  };

  const handleCopyPassword = async (pwd: string, code: string) => {
    try {
      await navigator.clipboard.writeText(pwd);
      setFeedback({ type: 'ok', text: `Copied password for ${code} to clipboard.` });
    } catch {
      setFeedback({ type: 'err', text: 'Clipboard access blocked by browser.' });
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pwdTarget) return;
    setFeedback(null);
    const savedPwd = newPwd.trim();
    if (
      savedPwd.length < 8 ||
      savedPwd.length > 128 ||
      !/[A-Za-z]/.test(savedPwd) ||
      !/[0-9]/.test(savedPwd)
    ) {
      setFeedback({
        type: 'err',
        text: 'New password must be 8–128 characters and include at least one letter and one number.',
      });
      return;
    }
    const targetId = pwdTarget.id;
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/admin/employees/${targetId}/password`,
        token,
        {
          method: 'PUT',
          body: JSON.stringify({ newPassword: savedPwd }),
        }
      );
      setRevealedPasswords((prev) => ({
        ...prev,
        [targetId]: { visible: true, password: savedPwd, loading: false },
      }));
      setFeedback({ type: 'ok', text: res.message });
      setPwdTarget(null);
      setNewPwd('');
      setShowResetPwd(false);
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Password update failed.',
      });
    }
  };

  const handleConfirmRemoveEmployee = async () => {
    if (!removeTarget) return;
    setRemovingEmp(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/admin/employees/${removeTarget.id}`,
        token,
        { method: 'DELETE' }
      );
      setRevealedPasswords((prev) => {
        const next = { ...prev };
        delete next[removeTarget.id];
        return next;
      });
      setRemoveTarget(null);
      setFeedback({ type: 'ok', text: res.message });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not remove employee.',
      });
    } finally {
      setRemovingEmp(false);
    }
  };

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/admin/announcements', token, {
        method: 'POST',
        body: JSON.stringify({
          title: annTitle,
          body: annBody,
          category: 'GENERAL',
        }),
      });
      setAnnTitle('');
      setAnnBody('');
      setFeedback({ type: 'ok', text: 'Announcement published to company home.' });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to post announcement.',
      });
    }
  };

  const handleDeleteAnnouncement = async (id: string, title: string) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/announcements/${id}`, token, {
        method: 'DELETE',
      });
      setFeedback({ type: 'ok', text: `Removed announcement "${title}".` });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to remove announcement.',
      });
    }
  };

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!deptLevel.trim()) {
      setFeedback({ type: 'err', text: 'Department Level is mandatory.' });
      return;
    }
    try {
      await apiFetch('/api/admin/departments', token, {
        method: 'POST',
        body: JSON.stringify({
          name: deptName,
          code: deptCode,
          level: deptLevel.trim(),
          wing: deptWing.trim(),
        }),
      });
      setDeptName('');
      setDeptCode('');
      setDeptLevel('');
      setDeptWing('');
      setFeedback({ type: 'ok', text: 'Department added to office structure.' });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to add department.',
      });
    }
  };

  const handleSaveEditDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDept) return;
    setFeedback(null);
    if (!editingDept.level.trim()) {
      setFeedback({ type: 'err', text: 'Department Level is mandatory.' });
      return;
    }
    try {
      await apiFetch(`/api/admin/departments/${editingDept.id}`, token, {
        method: 'PUT',
        body: JSON.stringify({
          name: editingDept.name,
          code: editingDept.code,
          level: editingDept.level.trim(),
          wing: editingDept.wing.trim(),
          description: editingDept.description,
        }),
      });
      setFeedback({
        type: 'ok',
        text: `Updated department "${editingDept.name}" (${editingDept.level}).`,
      });
      setEditingDept(null);
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update department.',
      });
    }
  };

  const handleDeleteDept = async (id: string, name: string) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/departments/${id}`, token, {
        method: 'DELETE',
      });
      setFeedback({ type: 'ok', text: `Removed department "${name}".` });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to remove department.',
      });
    }
  };

  const handleSaveLevelPolicy = async (
    level: string,
    casualTotal: number,
    sickTotal: number,
    earnedTotal: number
  ) => {
    setFeedback(null);
    try {
      await apiFetch('/api/admin/leave-policies', token, {
        method: 'PUT',
        body: JSON.stringify({
          level: level.trim(),
          casualTotal,
          sickTotal,
          earnedTotal,
        }),
      });
      setPolicyEdits((prev) => {
        const next = { ...prev };
        delete next[level];
        return next;
      });
      setFeedback({
        type: 'ok',
        text: `Saved leave balance policy for "${level.trim()}".`,
      });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save level leave policy.',
      });
    }
  };

  const handleAddLevelPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPolicyLevel.trim()) {
      setFeedback({ type: 'err', text: 'Please enter a level name.' });
      return;
    }
    await handleSaveLevelPolicy(
      newPolicyLevel.trim(),
      Number(newPolicyCasual) || 0,
      Number(newPolicySick) || 0,
      Number(newPolicyEarned) || 0
    );
    setNewPolicyLevel('');
  };

  const handleDeleteLevelPolicy = async (level: string) => {
    setFeedback(null);
    try {
      await apiFetch(
        `/api/admin/leave-policies/${encodeURIComponent(level)}`,
        token,
        { method: 'DELETE' }
      );
      setFeedback({
        type: 'ok',
        text: `Removed custom leave policy for "${level}".`,
      });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to remove leave policy.',
      });
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/admin/branches', token, {
        method: 'POST',
        body: JSON.stringify({
          name: branchName,
          city: branchCity,
          address: branchAddress,
          capacity: Number(branchCapacity) || 40,
        }),
      });
      setBranchName('');
      setBranchCity('');
      setBranchAddress('');
      setBranchCapacity(50);
      setFeedback({ type: 'ok', text: 'Office branch added to company structure.' });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to add office branch.',
      });
    }
  };

  const handleDeleteBranch = async (id: string, name: string) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/branches/${id}`, token, {
        method: 'DELETE',
      });
      setFeedback({ type: 'ok', text: `Removed office branch "${name}".` });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to remove office branch.',
      });
    }
  };

  const handleCreateHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/admin/holidays', token, {
        method: 'POST',
        body: JSON.stringify({
          date: holidayDate,
          name: holidayName,
          type: holidayType,
        }),
      });
      setHolidayDate('');
      setHolidayName('');
      setHolidayType('COMPANY');
      setFeedback({ type: 'ok', text: 'Holiday added to company calendar.' });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to add holiday.',
      });
    }
  };

  const handleDeleteHoliday = async (id: string, name: string) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/holidays/${id}`, token, {
        method: 'DELETE',
      });
      setFeedback({ type: 'ok', text: `Removed holiday "${name}".` });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to remove holiday.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-teal-600 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" />
            Administrator Control Center
          </p>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
            Employee Profiles, Passwords & Premises Setup
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setAddModalStep('form');
            setShowAddModal(true);
          }}
          className="px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          Add Employee
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-lg border text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {lastConfirmation && (
        <div className="p-4 rounded-xl bg-teal-50/70 border border-teal-200 text-xs space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <MailCheck className="w-4 h-4 text-teal-700 mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold text-slate-900">
                  Company Portal Registration Confirmation Dispatched
                </p>
                <p className="text-slate-600 mt-0.5">
                  Confirmation for{' '}
                  <span className="font-semibold text-slate-900">
                    {lastConfirmation.fullName}
                  </span>{' '}
                  (<span className="font-mono">{lastConfirmation.employeeCode}</span>)
                  {' '}sent to{' '}
                  <span className="font-mono font-semibold text-teal-800">
                    {lastConfirmation.recipientEmail}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLastConfirmation(null)}
              aria-label="Dismiss registration confirmation"
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-teal-200/70 text-[11px]">
            <div>
              <span className="text-slate-500">Company Workspace:</span>
              <p className="font-semibold text-slate-900">
                {lastConfirmation.companyName} ({lastConfirmation.companyCode})
              </p>
            </div>
            <div>
              <span className="text-slate-500">Delivery Status:</span>
              <p className="font-semibold text-emerald-700">
                {lastConfirmation.deliveryMode === 'SMTP'
                  ? 'Email Delivered (SMTP)'
                  : 'Confirmed in Portal Outbox'}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Actual DOJ:</span>
              <p className="font-mono font-semibold text-slate-900">
                {lastConfirmation.joiningDate}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Reference ID:</span>
              <p className="font-mono text-slate-700 truncate">
                {lastConfirmation.id}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Employee Management Table (Admin-Only Edit, Password Reveal/Reset & Removal) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Company Roster ({employees.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Admin can view or reset employee login passwords, update profiles, and
              remove departed members from the portal.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 font-semibold">Employee</th>
                <th className="py-3 px-4 font-semibold">Department & Role</th>
                <th className="py-3 px-4 font-semibold">Work Mode</th>
                <th className="py-3 px-4 font-semibold">Login Password</th>
                <th className="py-3 px-4 font-semibold text-right">Admin Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employees.map((emp) => {
                const pwdState = revealedPasswords[emp.id];
                const canRemove =
                  emp.id !== currentUserId && emp.employeeCode !== 'ADMIN-001';

                return (
                  <tr key={emp.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <EmployeeAvatar
                          avatarUrl={emp.avatarUrl}
                          gender={emp.gender}
                          name={emp.fullName}
                          className="w-8 h-8 rounded-full border border-slate-200 shrink-0"
                          emojiTextClass="text-base"
                        />
                        <div>
                          <p className="font-semibold text-slate-900">{emp.fullName}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {emp.employeeCode}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-900 font-medium">{emp.designation}</p>
                      <p className="text-slate-500">
                        {emp.department} · {emp.role}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-slate-800 font-medium">{emp.workMode}</span>
                      <span className="block text-[11px] text-slate-500">
                        {emp.isWfhExempt ? 'Geofence disabled' : 'Geofenced'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        {pwdState?.visible ? (
                          pwdState.loading ? (
                            <span className="text-[11px] text-slate-500">
                              Decrypting...
                            </span>
                          ) : pwdState.password ? (
                            <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-100 border border-slate-200">
                              <span className="font-mono text-[11px] font-semibold text-slate-900 select-all">
                                {pwdState.password}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyPassword(pwdState.password!, emp.employeeCode)
                                }
                                title="Copy password"
                                className="text-slate-500 hover:text-teal-700 cursor-pointer"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-amber-700">
                              Not cached — reset to view
                            </span>
                          )
                        ) : (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                              emp.loginEnabled
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {emp.loginEnabled ? '••••••••' : 'Needs Password'}
                          </span>
                        )}
                        {emp.loginEnabled && (
                          <button
                            type="button"
                            onClick={() => handleToggleRevealPassword(emp)}
                            className="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            {pwdState?.visible ? (
                              <>
                                <EyeOff className="w-3 h-3" />
                                Hide
                              </>
                            ) : (
                              <>
                                <Eye className="w-3 h-3" />
                                Show
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openTaxPayrollModal(emp.id)}
                          className="px-2.5 py-1.5 rounded-md border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          title="Edit Income Tax Computation, Chapter VI-A, Attendance Days & Salary Slip"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                          Tax &amp; Slip
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditEmployee(emp.id)}
                          className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPwdTarget(emp);
                            setNewPwd('');
                            setShowResetPwd(false);
                          }}
                          className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          Reset
                        </button>
                        {canRemove && (
                          <button
                            type="button"
                            onClick={() => setRemoveTarget(emp)}
                            className="px-2.5 py-1.5 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Company Details & Corporate Profile (Visible to All Employees) */}
      <form
        ref={companyDetailsSectionRef}
        onSubmit={handleSaveCompanyDetails}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-teal-600" />
              Company Details &amp; Corporate Profile
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Information saved here appears in the sidebar Company Details tab for every employee in this workspace.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-mono font-semibold self-start sm:self-auto">
            Code: {settings.companyCode || 'MYHR'}
          </span>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-14 h-14 rounded-xl border border-slate-200 bg-white p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
            {getSafeCompanyLogoSrc(logoUrl) ? (
              <img
                src={getSafeCompanyLogoSrc(logoUrl)!}
                alt={`${companyName || 'Company'} logo preview`}
                className="w-full h-full object-contain"
              />
            ) : (
              <Building2 className="w-6 h-6 text-slate-400" />
            )}
          </div>
          <div className="flex-1 space-y-2 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700">
                Company Logo (Displayed in Company Details &amp; Sidebar)
              </label>
              <div className="flex items-center gap-2">
                <label className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-teal-600" />
                  Upload Logo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      try {
                        const dataUrl = await readCompanyLogoFileAsDataUrl(file);
                        setLogoUrl(dataUrl);
                      } catch (err) {
                        setFeedback({
                          type: 'err',
                          text:
                            err instanceof Error
                              ? err.message
                              : 'Could not read logo image.',
                        });
                      }
                    }}
                    className="sr-only"
                  />
                </label>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoUrl('')}
                    className="px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] font-semibold text-red-700 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <input
              type="text"
              value={logoUrl.startsWith('data:image/') ? '' : logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder={
                logoUrl.startsWith('data:image/')
                  ? 'Uploaded image ready — click Save Company Details to apply'
                  : 'Or paste logo image URL (https://...)'
              }
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Company Display Name *
            </label>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g., Channel Soft Pvt. Ltd"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Registered Legal Name
            </label>
            <input
              type="text"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              placeholder="e.g., Channel Soft Private Limited"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tagline
            </label>
            <input
              type="text"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="Short motto or value proposition"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Entity Type
            </label>
            <select
              value={companyType}
              onChange={(e) => setCompanyType(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="Private Limited">Private Limited</option>
              <option value="Public Limited">Public Limited</option>
              <option value="LLP">Limited Liability Partnership (LLP)</option>
              <option value="Partnership">Partnership Firm</option>
              <option value="Proprietorship">Sole Proprietorship</option>
              <option value="Non-Profit">Non-Profit / Section 8</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Industry Sector
            </label>
            <input
              type="text"
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              placeholder="e.g., Software & IT Services"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Founded Year
            </label>
            <input
              type="text"
              maxLength={10}
              value={foundedYear}
              onChange={(e) => setFoundedYear(e.target.value)}
              placeholder="e.g., 2021"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Official Website
            </label>
            <input
              type="text"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://company.com"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              HR / Official Support Email
            </label>
            <input
              type="email"
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              placeholder="hr@company.com"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Corporate Contact Phone
            </label>
            <input
              type="text"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="+91 80 4123 9000"
              className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100">
          <p className="text-xs font-semibold text-slate-800 mb-3">
            Statutory &amp; Tax Identifiers
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Company PAN
              </label>
              <input
                type="text"
                value={companyPanNumber}
                onChange={(e) => setCompanyPanNumber(e.target.value.toUpperCase())}
                placeholder="AABCM1234F"
                className="w-full px-3 py-2 text-xs font-mono uppercase border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                TAN (TDS Account)
              </label>
              <input
                type="text"
                value={tanNumber}
                onChange={(e) => setTanNumber(e.target.value.toUpperCase())}
                placeholder="BLRM12345E"
                className="w-full px-3 py-2 text-xs font-mono uppercase border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                GSTIN
              </label>
              <input
                type="text"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                placeholder="29AABCM1234F1Z5"
                className="w-full px-3 py-2 text-xs font-mono uppercase border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                CIN / Registration ID
              </label>
              <input
                type="text"
                value={cinNumber}
                onChange={(e) => setCinNumber(e.target.value.toUpperCase())}
                placeholder="U72900KA2021PTC..."
                className="w-full px-3 py-2 text-xs font-mono uppercase border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            About Company (Overview for Employees)
          </label>
          <textarea
            rows={3}
            maxLength={800}
            value={aboutCompany}
            onChange={(e) => setAboutCompany(e.target.value)}
            placeholder="Describe your company's mission, core business, and employee culture..."
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingCompanyDetails}
            className="px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            {savingCompanyDetails ? 'Saving...' : 'Save Company Details'}
          </button>
        </div>
      </form>

      {/* Office Premises Geofence & Company Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleSaveSettings}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-teal-600" />
              Office Premises Geofence (20m – 150m Circle)
            </h2>
            <button
              type="button"
              onClick={handleUseCurrentGpsForHq}
              className="text-xs font-semibold text-teal-600 hover:text-teal-700 flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Navigation className="w-3.5 h-3.5" />
              Use My GPS
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Company Name
              </label>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                HQ Branch Name
              </label>
              <input
                type="text"
                value={hqName}
                onChange={(e) => setHqName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Office Address
            </label>
            <input
              type="text"
              value={hqAddress}
              onChange={(e) => setHqAddress(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                HQ Latitude
              </label>
              <input
                type="number"
                step="0.000001"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                HQ Longitude
              </label>
              <input
                type="number"
                step="0.000001"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-700">
                Allowed Premises Circle Radius (20m – 150m)
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={20}
                  max={150}
                  step={1}
                  value={radiusMeters}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (Number.isNaN(parsed)) return;
                    setRadiusMeters(Math.min(150, Math.max(0, Math.round(parsed))));
                  }}
                  onBlur={() => {
                    setRadiusMeters((prev) =>
                      Math.min(150, Math.max(20, Math.round(Number(prev) || 20)))
                    );
                  }}
                  className="w-16 px-2 py-1 text-right font-mono font-bold text-teal-700 border border-slate-300 rounded-md bg-white tabular-nums"
                />
                <span className="font-mono font-semibold text-slate-500">m</span>
              </div>
            </div>
            <input
              type="range"
              min={20}
              max={150}
              step={1}
              value={radiusMeters}
              onChange={(e) => setRadiusMeters(Number(e.target.value))}
              className="w-full accent-teal-600"
            />
            <div className="flex justify-between text-[11px] text-slate-400 font-mono">
              <span>20m strict</span>
              <span>75m balanced</span>
              <span>150m campus max</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Shift Start
              </label>
              <input
                type="time"
                value={shiftStart}
                onChange={(e) => setShiftStart(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Late Cutoff
              </label>
              <input
                type="time"
                value={lateCutoff}
                onChange={(e) => setLateCutoff(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Shift End
              </label>
              <input
                type="time"
                value={shiftEnd}
                onChange={(e) => setShiftEnd(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Working Days
            </label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_OPTIONS.map((w) => {
                const selected = workingDays.includes(w.day);
                return (
                  <button
                    key={w.day}
                    type="button"
                    onClick={() => toggleWorkingDay(w.day)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-teal-600 border-teal-600 text-white'
                        : 'bg-slate-50 border-slate-300 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {w.short}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-lg bg-[#081116] hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer"
          >
            Save Office Settings
          </button>
        </form>

        {/* Announcements + Holidays Column */}
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <form onSubmit={handlePostAnnouncement} className="space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-teal-600" />
                Company Announcements
              </h2>
              <input
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Announcement headline..."
                required
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <textarea
                rows={2}
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Message for all employees..."
                required
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                Post to Portal Home
              </button>
            </form>

            {announcements.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2 max-h-44 overflow-y-auto">
                {announcements.map((ann) => (
                  <div
                    key={ann.id}
                    className="flex items-start justify-between gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {ann.title}
                      </p>
                      <p className="text-[11px] text-slate-500 line-clamp-1">
                        {ann.body}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteAnnouncement(ann.id, ann.title)}
                      className="px-2 py-1 rounded-md border border-red-200 bg-white hover:bg-red-50 text-red-700 text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Holidays Add & Remove */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <form onSubmit={handleCreateHoliday} className="space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-teal-600" />
                Company Holidays ({holidays.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="date"
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                  required
                  className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={holidayName}
                  onChange={(e) => setHolidayName(e.target.value)}
                  placeholder="Holiday name..."
                  required
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <select
                  value={holidayType}
                  onChange={(e) =>
                    setHolidayType(
                      e.target.value as 'NATIONAL' | 'COMPANY' | 'OPTIONAL'
                    )
                  }
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="NATIONAL">NATIONAL</option>
                  <option value="COMPANY">COMPANY</option>
                  <option value="OPTIONAL">OPTIONAL</option>
                </select>
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Holiday
              </button>
            </form>

            {holidays.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2 max-h-48 overflow-y-auto">
                {holidays.map((hol) => (
                  <div
                    key={hol.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[11px] font-semibold text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md shrink-0 tabular-nums">
                        {hol.date}
                      </span>
                      <span className="font-medium text-slate-900 truncate">
                        {hol.name}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {hol.type}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteHoliday(hol.id, hol.name)}
                      className="px-2 py-1 rounded-md border border-red-200 bg-white hover:bg-red-50 text-red-700 text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Organization Structure: Departments & Office Branches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Departments (Level Mandatory, Wing Optional) */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <form onSubmit={handleCreateDept} className="space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-teal-600" />
              Org Departments ({departments.length})
            </h2>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="Department name *"
                required
                className="col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value)}
                placeholder="Code (FIN) *"
                required
                className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Level <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={deptLevel}
                  onChange={(e) => setDeptLevel(e.target.value)}
                  placeholder="e.g. Level 4 or L3 (Required)"
                  required
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Wing <span className="text-slate-400">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={deptWing}
                  onChange={(e) => setDeptWing(e.target.value)}
                  placeholder="e.g. North Wing (Optional)"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Department
            </button>
          </form>

          {departments.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2 max-h-60 overflow-y-auto">
              {departments.map((dept) => (
                <div
                  key={dept.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">
                      {dept.name}{' '}
                      <span className="font-mono text-[11px] text-slate-500">
                        ({dept.code})
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      <span className="font-medium text-teal-700">{dept.level}</span>
                      {dept.wing ? ` · ${dept.wing}` : ''}
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingDept({
                          id: dept.id,
                          name: dept.name,
                          code: dept.code,
                          level: dept.level || '',
                          wing: dept.wing || '',
                          description: dept.description || '',
                        })
                      }
                      className="px-2 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDept(dept.id, dept.name)}
                      className="px-2 py-1 rounded-md border border-red-200 bg-white hover:bg-red-50 text-red-700 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Office Branches */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <form onSubmit={handleCreateBranch} className="space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-teal-600" />
              Office Branches ({branches.length})
            </h2>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                placeholder="Branch name"
                required
                className="col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={branchCity}
                onChange={(e) => setBranchCity(e.target.value)}
                placeholder="City"
                required
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={branchAddress}
                onChange={(e) => setBranchAddress(e.target.value)}
                placeholder="Branch address"
                className="col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <input
                type="number"
                min={1}
                value={branchCapacity}
                onChange={(e) => setBranchCapacity(Number(e.target.value))}
                placeholder="Seats"
                className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Branch
            </button>
          </form>

          {branches.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2 max-h-52 overflow-y-auto">
              {branches.map((br) => (
                <div
                  key={br.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">
                      {br.name}{' '}
                      <span className="text-[11px] font-normal text-slate-500">
                        · {br.city} ({br.capacity} seats)
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{br.address}</p>
                  </div>
                  <button
                    type="button"
                    disabled={branches.length <= 1}
                    onClick={() => handleDeleteBranch(br.id, br.name)}
                    title={
                      branches.length <= 1
                        ? 'At least one branch must remain active'
                        : 'Remove branch'
                    }
                    className="px-2 py-1 rounded-md border border-red-200 bg-white hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed text-red-700 text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Leave Balances by Level (Admin Customization) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-teal-600" />
              Leave Balances by Level
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize annual Casual, Sick, and Earned leave days per Level.
              Employees inherit their department&apos;s level quota automatically
              unless given an individual override.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleAddLevelPolicy}
          className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs items-end"
        >
          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-700 mb-1">
              Level Name <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={newPolicyLevel}
              onChange={(e) => setNewPolicyLevel(e.target.value)}
              placeholder="e.g. Level 6 or Executive"
              required
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Casual Days
            </label>
            <input
              type="number"
              min={0}
              max={365}
              value={newPolicyCasual}
              onChange={(e) => setNewPolicyCasual(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Sick Days
            </label>
            <input
              type="number"
              min={0}
              max={365}
              value={newPolicySick}
              onChange={(e) => setNewPolicySick(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <label className="block font-medium text-slate-700 mb-1">
                Earned
              </label>
              <input
                type="number"
                min={0}
                max={365}
                value={newPolicyEarned}
                onChange={(e) => setNewPolicyEarned(e.target.value)}
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold whitespace-nowrap cursor-pointer"
            >
              Add Level
            </button>
          </div>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4 font-semibold">Level</th>
                <th className="py-2.5 px-4 font-semibold">Linked Departments</th>
                <th className="py-2.5 px-4 font-semibold">Casual (Days)</th>
                <th className="py-2.5 px-4 font-semibold">Sick (Days)</th>
                <th className="py-2.5 px-4 font-semibold">Earned (Days)</th>
                <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(() => {
                const map = new Map<string, LevelLeavePolicy>();
                levelLeavePolicies.forEach((p) => {
                  map.set(p.level.trim().toLowerCase(), p);
                });
                departments.forEach((d) => {
                  const lvl = d.level?.trim();
                  if (lvl && !map.has(lvl.toLowerCase())) {
                    map.set(lvl.toLowerCase(), {
                      level: lvl,
                      casualTotal: 12,
                      sickTotal: 8,
                      earnedTotal: 15,
                    });
                  }
                });
                const combined = Array.from(map.values());
                if (combined.length === 0) {
                  return (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-6 px-4 text-center text-slate-500"
                      >
                        No level leave policies configured yet. Add one above.
                      </td>
                    </tr>
                  );
                }
                return combined.map((pol) => {
                  const draft = policyEdits[pol.level] || {
                    casualTotal: String(pol.casualTotal),
                    sickTotal: String(pol.sickTotal),
                    earnedTotal: String(pol.earnedTotal),
                  };
                  const linkedDepts = departments
                    .filter(
                      (d) =>
                        (d.level || '').trim().toLowerCase() ===
                        pol.level.trim().toLowerCase()
                    )
                    .map((d) => d.name);
                  const isSavedPolicy = levelLeavePolicies.some(
                    (p) =>
                      p.level.trim().toLowerCase() ===
                      pol.level.trim().toLowerCase()
                  );

                  return (
                    <tr key={pol.level} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        {pol.level}
                      </td>
                      <td className="py-2.5 px-4 text-slate-500">
                        {linkedDepts.length > 0
                          ? linkedDepts.join(', ')
                          : 'Custom / Unlinked'}
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="number"
                          min={0}
                          max={365}
                          value={draft.casualTotal}
                          onChange={(e) =>
                            setPolicyEdits((prev) => ({
                              ...prev,
                              [pol.level]: { ...draft, casualTotal: e.target.value },
                            }))
                          }
                          className="w-20 px-2.5 py-1.5 font-mono border border-slate-300 rounded-md tabular-nums"
                        />
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="number"
                          min={0}
                          max={365}
                          value={draft.sickTotal}
                          onChange={(e) =>
                            setPolicyEdits((prev) => ({
                              ...prev,
                              [pol.level]: { ...draft, sickTotal: e.target.value },
                            }))
                          }
                          className="w-20 px-2.5 py-1.5 font-mono border border-slate-300 rounded-md tabular-nums"
                        />
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="number"
                          min={0}
                          max={365}
                          value={draft.earnedTotal}
                          onChange={(e) =>
                            setPolicyEdits((prev) => ({
                              ...prev,
                              [pol.level]: { ...draft, earnedTotal: e.target.value },
                            }))
                          }
                          className="w-20 px-2.5 py-1.5 font-mono border border-slate-300 rounded-md tabular-nums"
                        />
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleSaveLevelPolicy(
                                pol.level,
                                Number(draft.casualTotal) || 0,
                                Number(draft.sickTotal) || 0,
                                Number(draft.earnedTotal) || 0
                              )
                            }
                            className="px-2.5 py-1.5 rounded-md bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer"
                          >
                            Save
                          </button>
                          {isSavedPolicy && (
                            <button
                              type="button"
                              onClick={() => handleDeleteLevelPolicy(pol.level)}
                              className="px-2 py-1.5 rounded-md border border-red-200 bg-white hover:bg-red-50 text-red-700 font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              Remove
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                });
              })()}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Employee Modal (Structured Form + Salary Overview Step) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full p-6 space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-[11px] font-mono font-semibold text-teal-600 uppercase tracking-wider">
                  {addModalStep === 'form'
                    ? 'Step 1 of 2 · Details, Statutory IDs & Salary Structure'
                    : 'Step 2 of 2 · Salary Structure Overview'}
                </p>
                <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                  {addModalStep === 'form'
                    ? 'Add New Employee'
                    : `Review Salary & Profile · ${newEmp.fullName}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setAddModalStep('form');
                  setAddModalError('');
                }}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {addModalError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                {addModalError}
              </div>
            )}

            {addModalStep === 'form' ? (
              <form onSubmit={handleReviewNewEmployee} className="space-y-5">
                {/* Identity & Role */}
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Identity & Statutory Details
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Employee ID <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="EMP-1005"
                        value={newEmp.employeeCode}
                        onChange={(e) => {
                          setFieldVerification(null);
                          setNewEmp({
                            ...newEmp,
                            employeeCode: e.target.value.toUpperCase(),
                          });
                        }}
                        className={`w-full px-3 py-2 font-mono uppercase border rounded-lg ${
                          duplicateEmployeeMatch ||
                          (fieldVerification?.employeeCode &&
                            !fieldVerification.employeeCode.valid)
                            ? 'border-red-400 bg-red-50/40'
                            : 'border-slate-300'
                        }`}
                      />
                      <p
                        className={`mt-1 text-[11px] flex items-center gap-1 ${
                          !cleanNewEmpCode
                            ? 'text-slate-400'
                            : duplicateEmployeeMatch ||
                              (fieldVerification?.employeeCode &&
                                !fieldVerification.employeeCode.valid)
                            ? 'text-red-600'
                            : 'text-emerald-700'
                        }`}
                      >
                        {!cleanNewEmpCode ? (
                          'Must be unique across the company (e.g. EMP-1005)'
                        ) : duplicateEmployeeMatch ? (
                          <>
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            <span>
                              Duplicate ID: already assigned to {duplicateEmployeeMatch.fullName}
                            </span>
                          </>
                        ) : fieldVerification?.employeeCode &&
                          !fieldVerification.employeeCode.valid ? (
                          <>
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            <span>{fieldVerification.employeeCode.message}</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>Unique Employee ID available ({cleanNewEmpCode})</span>
                          </>
                        )}
                      </p>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Initial Password <span className="text-red-600">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showNewEmpPwd ? 'text' : 'password'}
                          required
                          minLength={8}
                          placeholder="Min 8 chars (letters & numbers)"
                          value={newEmp.password}
                          onChange={(e) =>
                            setNewEmp({ ...newEmp, password: e.target.value })
                          }
                          className="w-full px-3 py-2 pr-9 border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewEmpPwd((v) => !v)}
                          aria-label={showNewEmpPwd ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showNewEmpPwd ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Full Name <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={newEmp.fullName}
                        onChange={(e) =>
                          setNewEmp({ ...newEmp, fullName: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Work Email <span className="text-red-600">*</span>
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="email"
                          required
                          placeholder="name@company.com"
                          value={newEmp.email}
                          onChange={(e) => {
                            setFieldVerification(null);
                            setNewEmp({ ...newEmp, email: e.target.value });
                          }}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={verifyingFields || !newEmp.email.trim()}
                          onClick={runServerVerification}
                          className="px-2.5 py-2 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 disabled:opacity-50 text-teal-700 font-semibold whitespace-nowrap cursor-pointer"
                        >
                          {verifyingFields ? '...' : 'Verify'}
                        </button>
                      </div>
                      {newEmp.email.trim() && (
                        <p
                          className={`mt-1 text-[11px] flex items-center gap-1 ${
                            fieldVerification
                              ? fieldVerification.workEmail.valid
                                ? 'text-emerald-700'
                                : 'text-red-600'
                              : WORK_EMAIL_REGEX.test(newEmp.email.trim())
                              ? 'text-teal-700'
                              : 'text-red-600'
                          }`}
                        >
                          {fieldVerification ? (
                            fieldVerification.workEmail.valid ? (
                              <>
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span>{fieldVerification.workEmail.message}</span>
                              </>
                            ) : (
                              <>
                                <AlertCircle className="w-3 h-3 shrink-0" />
                                <span>{fieldVerification.workEmail.message}</span>
                              </>
                            )
                          ) : WORK_EMAIL_REGEX.test(newEmp.email.trim()) ? (
                            'Format valid · Click Verify or Review to confirm portal email'
                          ) : (
                            'Enter a valid work email (e.g. name@company.com)'
                          )}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Phone
                      </label>
                      <input
                        type="text"
                        value={newEmp.phone}
                        onChange={(e) =>
                          setNewEmp({ ...newEmp, phone: e.target.value })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Designation <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={newEmp.designation}
                        onChange={(e) =>
                          setNewEmp({ ...newEmp, designation: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        PAN Number <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={10}
                        placeholder="ABCDE1234F"
                        value={newEmp.panNumber}
                        onChange={(e) => {
                          setFieldVerification(null);
                          setNewEmp({
                            ...newEmp,
                            panNumber: e.target.value
                              .toUpperCase()
                              .replace(/[^A-Z0-9]/g, '')
                              .slice(0, 10),
                          });
                        }}
                        className="w-full px-3 py-2 font-mono uppercase border border-slate-300 rounded-lg"
                      />
                      <p
                        className={`mt-1 text-[11px] flex items-center gap-1 ${
                          !newEmp.panNumber
                            ? 'text-slate-400'
                            : PAN_REGEX.test(newEmp.panNumber.trim().toUpperCase())
                            ? fieldVerification && !fieldVerification.pan.valid
                              ? 'text-red-600'
                              : 'text-emerald-700'
                            : 'text-red-600'
                        }`}
                      >
                        {!newEmp.panNumber ? (
                          '5 letters, 4 digits, 1 letter (e.g. ABCDE1234F)'
                        ) : PAN_REGEX.test(newEmp.panNumber.trim().toUpperCase()) ? (
                          fieldVerification && !fieldVerification.pan.valid ? (
                            <>
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              <span>{fieldVerification.pan.message}</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>Verified PAN format</span>
                            </>
                          )
                        ) : (
                          'Must follow 5 letters, 4 digits, 1 letter format'
                        )}
                      </p>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Aadhaar Number <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        maxLength={12}
                        placeholder="12 digits only (e.g. 123456789012)"
                        value={newEmp.aadhaarNumber}
                        onChange={(e) => {
                          setFieldVerification(null);
                          setNewEmp({
                            ...newEmp,
                            aadhaarNumber: e.target.value
                              .replace(/\D/g, '')
                              .slice(0, 12),
                          });
                        }}
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                      />
                      <p
                        className={`mt-1 text-[11px] flex items-center gap-1 ${
                          !newEmp.aadhaarNumber
                            ? 'text-slate-400'
                            : AADHAAR_REGEX.test(newEmp.aadhaarNumber)
                            ? fieldVerification && !fieldVerification.aadhaar.valid
                              ? 'text-red-600'
                              : 'text-emerald-700'
                            : 'text-red-600'
                        }`}
                      >
                        {!newEmp.aadhaarNumber ? (
                          '12 digits only (0/12)'
                        ) : AADHAAR_REGEX.test(newEmp.aadhaarNumber) ? (
                          fieldVerification && !fieldVerification.aadhaar.valid ? (
                            <>
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              <span>{fieldVerification.aadhaar.message}</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>Verified 12-digit Aadhaar</span>
                            </>
                          )
                        ) : (
                          `${newEmp.aadhaarNumber.length}/12 digits — must be 12 digits only`
                        )}
                      </p>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        UAN Number <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        maxLength={12}
                        placeholder="12-digit UAN (e.g. 100948271102)"
                        value={newEmp.uanNumber}
                        onChange={(e) => {
                          setFieldVerification(null);
                          setNewEmp({
                            ...newEmp,
                            uanNumber: e.target.value
                              .replace(/\D/g, '')
                              .slice(0, 12),
                          });
                        }}
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                      />
                      <p
                        className={`mt-1 text-[11px] flex items-center gap-1 ${
                          !newEmp.uanNumber
                            ? 'text-slate-400'
                            : UAN_REGEX.test(newEmp.uanNumber)
                            ? fieldVerification && !fieldVerification.uan.valid
                              ? 'text-red-600'
                              : 'text-emerald-700'
                            : 'text-red-600'
                        }`}
                      >
                        {!newEmp.uanNumber ? (
                          '12-digit EPFO UAN (0/12)'
                        ) : UAN_REGEX.test(newEmp.uanNumber) ? (
                          fieldVerification && !fieldVerification.uan.valid ? (
                            <>
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              <span>{fieldVerification.uan.message}</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>Verified 12-digit UAN</span>
                            </>
                          )
                        ) : (
                          `${newEmp.uanNumber.length}/12 digits — must be 12 digits`
                        )}
                      </p>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Department
                      </label>
                      <select
                        value={newEmp.department}
                        onChange={(e) =>
                          setNewEmp({ ...newEmp, department: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        {departments.map((d) => (
                          <option key={d.id} value={d.name}>
                            {d.name} ({d.level})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Level Override{' '}
                        <span className="text-slate-400">(Optional)</span>
                      </label>
                      <input
                        type="text"
                        placeholder="Inherits from Dept"
                        value={newEmp.level}
                        onChange={(e) =>
                          setNewEmp({ ...newEmp, level: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Role
                        </label>
                        <select
                          value={newEmp.role}
                          onChange={(e) =>
                            setNewEmp({ ...newEmp, role: e.target.value as Role })
                          }
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="EMPLOYEE">EMPLOYEE</option>
                          <option value="HR">HR</option>
                          <option value="ADMIN">ADMIN</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Work Mode
                        </label>
                        <select
                          value={newEmp.workMode}
                          onChange={(e) =>
                            setNewEmp({
                              ...newEmp,
                              workMode: e.target.value as WorkMode,
                              isWfhExempt: e.target.value === 'WFH',
                            })
                          }
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="ONSITE">ONSITE</option>
                          <option value="HYBRID">HYBRID</option>
                          <option value="WFH">WFH</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Date of Joining (Actual DOJ) */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
                      Date of Joining (Actual DOJ)
                    </h4>
                    <span className="text-[11px] text-slate-500">
                      Considered as the employee&apos;s official DOJ even if different from profile creation date
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Joining Date <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={newEmp.joiningDate}
                        onChange={(e) =>
                          setNewEmp({ ...newEmp, joiningDate: e.target.value })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Gender, Nationality & Profile Picture Placeholder */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
                    Demographics & Profile Picture
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center text-xs">
                    <div className="flex items-center gap-3 sm:col-span-1">
                      <EmployeeAvatar
                        avatarUrl={
                          newEmp.avatarUrl ||
                          getGenderEmojiPlaceholder(newEmp.gender)
                        }
                        gender={newEmp.gender}
                        name={newEmp.fullName || 'New Employee'}
                        className="w-14 h-14 rounded-full border border-slate-200 shrink-0"
                        emojiTextClass="text-2xl"
                      />
                      <div className="space-y-1.5">
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer">
                          <Upload className="w-3 h-3" />
                          <span>Upload Photo</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              try {
                                const dataUrl = await readAvatarFileAsDataUrl(file);
                                setNewEmp((prev) => ({ ...prev, avatarUrl: dataUrl }));
                                setAddModalError('');
                              } catch (err) {
                                setAddModalError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Could not read image.'
                                );
                              }
                            }}
                          />
                        </label>
                        {!isEmojiPlaceholder(newEmp.avatarUrl) && (
                          <button
                            type="button"
                            onClick={() =>
                              setNewEmp((prev) => ({ ...prev, avatarUrl: '' }))
                            }
                            className="block text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            Reset to default icon
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Gender
                      </label>
                      <select
                        value={newEmp.gender}
                        onChange={(e) => {
                          const g = e.target.value as Gender;
                          setNewEmp((prev) => ({
                            ...prev,
                            gender: g,
                            avatarUrl: isEmojiPlaceholder(prev.avatarUrl)
                              ? getGenderEmojiPlaceholder(g)
                              : prev.avatarUrl,
                          }));
                        }}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="MALE">Male</option>
                        <option value="FEMALE">Female</option>
                        <option value="OTHER">Other</option>
                        <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Nationality
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Indian"
                        value={newEmp.nationality}
                        onChange={(e) =>
                          setNewEmp({ ...newEmp, nationality: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Bank Details for Salary Disbursement */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
                    Bank Details (For Salary Disbursement)
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Name on Bank Record
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. As per passbook"
                        value={newEmp.accountHolderName}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            accountHolderName: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Bank Name
                      </label>
                      <BankNameCombobox
                        value={newEmp.bankName}
                        onChange={(bankName) =>
                          setNewEmp({ ...newEmp, bankName })
                        }
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Account Number
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 50100234891234"
                        value={newEmp.accountNumber}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            accountNumber: e.target.value.replace(/\s+/g, ''),
                          })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        IFSC Code
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. HDFC0001234"
                        value={newEmp.ifscCode}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            ifscCode: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-full px-3 py-2 font-mono uppercase border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Bank Branch
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Indiranagar, Bengaluru"
                        value={newEmp.bankBranch}
                        onChange={(e) =>
                          setNewEmp({ ...newEmp, bankBranch: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          Acct Type
                        </label>
                        <select
                          value={newEmp.accountType}
                          onChange={(e) =>
                            setNewEmp({
                              ...newEmp,
                              accountType: e.target.value as
                                | 'SALARY'
                                | 'SAVINGS'
                                | 'CURRENT',
                            })
                          }
                          className="w-full px-2 py-2 border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="SALARY">Salary</option>
                          <option value="SAVINGS">Savings</option>
                          <option value="CURRENT">Current</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          UPI ID (Opt.)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. name@okicici"
                          value={newEmp.upiId}
                          onChange={(e) =>
                            setNewEmp({ ...newEmp, upiId: e.target.value })
                          }
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Salary Structure: Earnings */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
                      Monthly Salary Earnings (INR)
                    </h4>
                    <span className="font-mono text-xs font-bold text-teal-700 tabular-nums">
                      Gross: {formatCurrency(newEmpGross, 'INR')}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Basic Salary
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newEmp.basic}
                        onChange={(e) =>
                          setNewEmp({ ...newEmp, basic: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        HRA
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newEmp.hra}
                        onChange={(e) =>
                          setNewEmp({ ...newEmp, hra: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Medical Allowance
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newEmp.medicalAllowance}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            medicalAllowance: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Conveyance Allowance
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newEmp.conveyance}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            conveyance: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Special Allowance
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newEmp.specialAllowance}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            specialAllowance: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        OT Allowance
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newEmp.overtimeAllowance}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            overtimeAllowance: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Internet Allowance
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newEmp.internetAllowance}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            internetAllowance: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Salary Structure: Deductions */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
                      Monthly Deductions &amp; Standard Tax Regime (INR)
                    </h4>
                    <span className="font-mono text-xs font-bold text-red-700 tabular-nums">
                      Total Deductions: {formatCurrency(newEmpDeductions, 'INR')}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs p-3 rounded-lg bg-white border border-slate-200">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Income Tax Regime
                      </label>
                      <select
                        value={newEmp.taxRegime}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            taxRegime: e.target.value as TaxRegime,
                          })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="NEW">New Regime (u/s 115BAC · Std Ded ₹75,000)</option>
                        <option value="OLD">Old Regime (Std Ded ₹50,000 + Sec 10/VI-A)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Monthly TDS Mode
                      </label>
                      <select
                        value={newEmp.tdsMode}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            tdsMode: e.target.value as 'AUTO' | 'MANUAL',
                          })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="AUTO">
                          Auto-Calculated from Income Tax Computation
                        </option>
                        <option value="MANUAL">Manual Monthly Override</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        PF Deduction
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newEmp.pfDeduction}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            pfDeduction: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Professional Tax
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newEmp.professionalTax}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            professionalTax: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Income Tax (TDS){' '}
                        <span className="text-[10px] font-normal text-teal-700">
                          {newEmp.tdsMode === 'AUTO' ? '(Auto Slab)' : '(Manual)'}
                        </span>
                      </label>
                      <input
                        type="number"
                        min={0}
                        disabled={newEmp.tdsMode === 'AUTO'}
                        value={effectiveNewEmpTds}
                        onChange={(e) =>
                          setNewEmp({ ...newEmp, tds: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Medical Insurance
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newEmp.medicalInsuranceDeduction}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            medicalInsuranceDeduction: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Other Deduction
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={newEmp.otherDeduction}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            otherDeduction: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Other Deduction Note
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Canteen / Loan"
                        value={newEmp.otherDeductionNote}
                        onChange={(e) =>
                          setNewEmp({
                            ...newEmp,
                            otherDeductionNote: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={newEmp.isWfhExempt}
                    onChange={(e) =>
                      setNewEmp({ ...newEmp, isWfhExempt: e.target.checked })
                    }
                    className="rounded border-slate-300 accent-teal-600"
                  />
                  Disable office premises geofence check for this employee (Permanent WFH)
                </label>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200">
                  <p className="text-xs text-slate-600 font-mono tabular-nums">
                    Net Take-Home:{' '}
                    <span className="font-bold text-slate-900">
                      {formatCurrency(newEmpNet, 'INR')}
                    </span>{' '}
                    / month
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddModal(false);
                        setAddModalStep('form');
                        setAddModalError('');
                      }}
                      className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={verifyingFields}
                      className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                    >
                      {verifyingFields
                        ? 'Verifying IDs & Email...'
                        : 'Review Salary Overview →'}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              /* Step 2: Admin Salary Structure & Employee Overview Before Saving */
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div className="flex items-center gap-3">
                    <EmployeeAvatar
                      avatarUrl={
                        newEmp.avatarUrl ||
                        getGenderEmojiPlaceholder(newEmp.gender)
                      }
                      gender={newEmp.gender}
                      name={newEmp.fullName || 'New Employee'}
                      className="w-11 h-11 rounded-full border border-slate-200 shrink-0"
                      emojiTextClass="text-xl"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {newEmp.fullName}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {newEmp.employeeCode.toUpperCase()} · {newEmp.role}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {newEmp.gender}
                        {newEmp.nationality.trim()
                          ? ` · ${newEmp.nationality.trim()}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div>
                    <p className="text-slate-400">Department, Role &amp; DOJ</p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {newEmp.designation}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {newEmp.department} ({newEmp.workMode}) · DOJ{' '}
                      <span className="font-mono font-semibold text-slate-700">
                        {newEmp.joiningDate}
                      </span>
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">PAN & Aadhaar</p>
                    <p className="font-mono font-semibold text-slate-900 mt-0.5">
                      PAN: {newEmp.panNumber.trim().toUpperCase()}
                    </p>
                    <p className="font-mono text-[11px] text-slate-600 tabular-nums">
                      Aadhaar: {newEmp.aadhaarNumber.replace(/[\s-]/g, '').trim()}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">UAN & Email</p>
                    <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                      {newEmp.uanNumber.trim() || 'Not Assigned'}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {newEmp.email}
                    </p>
                  </div>
                </div>

                {/* Bank Details Overview */}
                <div className="p-3.5 rounded-xl bg-white border border-slate-200 text-xs grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <p className="text-slate-400">Name on Bank Record</p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {newEmp.accountHolderName.trim() || newEmp.fullName}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Bank & Branch</p>
                    <p className="font-semibold text-slate-900 mt-0.5">
                      {newEmp.bankName.trim() || '—'}
                      {newEmp.bankBranch.trim() ? ` · ${newEmp.bankBranch.trim()}` : ''}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Account No. & IFSC</p>
                    <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                      {newEmp.accountNumber.trim() || '—'}{' '}
                      {newEmp.ifscCode.trim() ? `· ${newEmp.ifscCode.trim().toUpperCase()}` : ''}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
                    <h4 className="font-semibold text-slate-700 uppercase tracking-wider text-[11px] pb-2 border-b border-slate-100">
                      Earnings Breakdown
                    </h4>
                    {[
                      ['Basic Salary', newEmp.basic],
                      ['House Rent Allowance (HRA)', newEmp.hra],
                      ['Medical Allowance', newEmp.medicalAllowance],
                      ['Conveyance Allowance', newEmp.conveyance],
                      ['Special Allowance', newEmp.specialAllowance],
                      ['OT (Overtime) Allowance', newEmp.overtimeAllowance],
                      ['Internet Allowance', newEmp.internetAllowance],
                    ].map(([label, val]) => (
                      <div
                        key={String(label)}
                        className="flex items-center justify-between py-1 border-b border-slate-50"
                      >
                        <span className="text-slate-600">{label}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(Number(val) || 0, 'INR')}
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between pt-2 font-bold text-teal-700">
                      <span>Gross Monthly Earnings</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(newEmpGross, 'INR')}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-2">
                    <h4 className="font-semibold text-slate-700 uppercase tracking-wider text-[11px] pb-2 border-b border-slate-100">
                      Deductions &amp; Standard Tax ({newEmp.taxRegime === 'NEW' ? 'New Regime' : 'Old Regime'})
                    </h4>
                    {[
                      ['Provident Fund (PF)', newEmp.pfDeduction],
                      ['Professional Tax', newEmp.professionalTax],
                      [
                        `Income Tax (TDS · ${newEmp.tdsMode === 'AUTO' ? 'Auto' : 'Manual'})`,
                        effectiveNewEmpTds,
                      ],
                      ['Medical Insurance Deduction', newEmp.medicalInsuranceDeduction],
                      [
                        newEmp.otherDeductionNote.trim()
                          ? `Other (${newEmp.otherDeductionNote.trim()})`
                          : 'Other Deductions',
                        newEmp.otherDeduction,
                      ],
                    ].map(([label, val]) => (
                      <div
                        key={String(label)}
                        className="flex items-center justify-between py-1 border-b border-slate-50"
                      >
                        <span className="text-slate-600">{label}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(Number(val) || 0, 'INR')}
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between pt-2 font-bold text-red-700">
                      <span>Total Monthly Deductions</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(newEmpDeductions, 'INR')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 pt-1">
                      Annual Net Tax Payable:{' '}
                      <span className="font-mono font-semibold text-slate-800">
                        {formatCurrency(
                          newEmpTaxPreview?.taxComputation.netTaxPayable19 ?? 0,
                          'INR'
                        )}
                      </span>{' '}
                      (after Sec 87A rebate &amp; 4% cess)
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-[#081116] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-400">
                      Net Monthly Take-Home Pay
                    </p>
                    <p className="font-display text-2xl font-bold text-teal-400 tabular-nums mt-0.5">
                      {formatCurrency(newEmpNet, 'INR')}
                    </p>
                  </div>
                  <div className="text-xs sm:text-right text-slate-300 tabular-nums">
                    <p>
                      Annual Gross CTC:{' '}
                      <span className="font-mono font-semibold text-white">
                        {formatCurrency(newEmpGross * 12, 'INR')}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Annual Net:{' '}
                      <span className="font-mono">
                        {formatCurrency(newEmpNet * 12, 'INR')}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs flex items-start gap-2.5">
                  <MailCheck className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                  <div className="text-emerald-900">
                    <p className="font-semibold">
                      Identity Verified &amp; Portal Registration Confirmation Ready
                    </p>
                    <p className="text-[11px] text-emerald-800 mt-0.5">
                      Employee ID (<span className="font-mono">{newEmp.employeeCode.trim().toUpperCase()}</span>),
                      PAN (<span className="font-mono">{newEmp.panNumber.toUpperCase()}</span>),
                      Aadhaar (<span className="font-mono">{newEmp.aadhaarNumber}</span>), and UAN (
                      <span className="font-mono">{newEmp.uanNumber}</span>) passed verification.
                      Confirming will register the employee and send a portal confirmation to{' '}
                      <span className="font-mono font-semibold">{newEmp.email.trim()}</span>
                      {fieldVerification?.workEmail.mxVerified &&
                      fieldVerification.workEmail.mxHost
                        ? ` (mail server verified: ${fieldVerification.workEmail.mxHost})`
                        : ''}.
                    </p>
                  </div>
                </div>

                <div className="flex justify-between gap-2 pt-2">
                  <button
                    type="button"
                    disabled={savingNewEmp}
                    onClick={() => setAddModalStep('form')}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    ← Back to Edit
                  </button>
                  <button
                    type="button"
                    disabled={savingNewEmp}
                    onClick={handleCreateEmployee}
                    className="px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    {savingNewEmp ? 'Saving Employee...' : 'Confirm & Save Employee'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Employee Profile & Salary Modal (Admin-Only) */}
      {editingEmp && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEditEmployee}
            className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-4 my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-mono text-teal-600">
                  Editing {editingEmp.employeeCode}
                </p>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Edit Employee Profile &amp; Salary
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = editingEmp;
                    setEditingEmp(null);
                    setTaxPayrollEmp(target);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Open Tax &amp; Slip Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setEditingEmp(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Profile Picture & Demographics (Admin Editable) */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center text-xs">
              <div className="flex items-center gap-3">
                <EmployeeAvatar
                  avatarUrl={editingEmp.avatarUrl}
                  gender={editingEmp.gender}
                  name={editingEmp.fullName}
                  className="w-12 h-12 rounded-full border border-slate-200 shrink-0"
                  emojiTextClass="text-2xl"
                />
                <div className="space-y-1">
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer">
                    <Upload className="w-3 h-3" />
                    <span>Change Photo</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file || !editingEmp) return;
                        try {
                          const dataUrl = await readAvatarFileAsDataUrl(file);
                          setEditingEmp({ ...editingEmp, avatarUrl: dataUrl });
                        } catch (err) {
                          setFeedback({
                            type: 'err',
                            text:
                              err instanceof Error
                                ? err.message
                                : 'Could not load image.',
                          });
                        }
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingEmp({
                        ...editingEmp,
                        avatarUrl: getGenderEmojiPlaceholder(editingEmp.gender),
                      })
                    }
                    className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Use Default Icon
                  </button>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Gender
                </label>
                <select
                  value={editingEmp.gender || 'MALE'}
                  onChange={(e) => {
                    const g = e.target.value as Gender;
                    setEditingEmp({
                      ...editingEmp,
                      gender: g,
                      avatarUrl: isEmojiPlaceholder(editingEmp.avatarUrl)
                        ? getGenderEmojiPlaceholder(g)
                        : editingEmp.avatarUrl,
                    });
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                  <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Nationality
                </label>
                <input
                  type="text"
                  placeholder="e.g. Indian"
                  value={editingEmp.nationality || ''}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, nationality: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editingEmp.fullName}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, fullName: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  value={editingEmp.email}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, email: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Phone
                </label>
                <input
                  type="text"
                  value={editingEmp.phone}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, phone: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Date of Joining (Actual DOJ)
                </label>
                <input
                  type="date"
                  required
                  value={editingEmp.joiningDate}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, joiningDate: e.target.value })
                  }
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Department
                </label>
                <select
                  value={editingEmp.department}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, department: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name} ({d.level})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Level <span className="text-slate-400">(Leave Policy Tier)</span>
                </label>
                <input
                  type="text"
                  placeholder="Inherits from Department"
                  value={editingEmp.level || ''}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, level: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Designation
                </label>
                <input
                  type="text"
                  required
                  value={editingEmp.designation}
                  onChange={(e) =>
                    setEditingEmp({ ...editingEmp, designation: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Work Mode
                </label>
                <select
                  value={editingEmp.workMode}
                  onChange={(e) =>
                    setEditingEmp({
                      ...editingEmp,
                      workMode: e.target.value as WorkMode,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ONSITE">ONSITE</option>
                  <option value="HYBRID">HYBRID</option>
                  <option value="WFH">WFH</option>
                </select>
              </div>
              {editingEmp.salary && (
                <>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      PAN Number
                    </label>
                    <input
                      type="text"
                      value={editingEmp.panNumber ?? editingEmp.salary.panMasked}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          panNumber: e.target.value.toUpperCase(),
                        })
                      }
                      className="w-full px-3 py-2 font-mono uppercase border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Aadhaar Number
                    </label>
                    <input
                      type="text"
                      value={editingEmp.aadhaarNumber ?? ''}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          aadhaarNumber: e.target.value,
                        })
                      }
                      placeholder="12-digit Aadhaar"
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      UAN Number
                    </label>
                    <input
                      type="text"
                      value={editingEmp.salary.uanNumber}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            uanNumber: e.target.value,
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Name on Bank Record
                    </label>
                    <input
                      type="text"
                      value={editingEmp.salary.accountHolderName ?? ''}
                      placeholder="As per bank passbook"
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            accountHolderName: e.target.value,
                          },
                        })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Bank Name
                    </label>
                    <BankNameCombobox
                      value={editingEmp.salary.bankName}
                      onChange={(bankName) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            bankName,
                          },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Bank Account Number
                    </label>
                    <input
                      type="text"
                      value={editingEmp.salary.accountNumber ?? ''}
                      placeholder={`•••• ${editingEmp.salary.accountLast4 || '4401'}`}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            accountNumber: e.target.value.replace(/\s+/g, ''),
                            accountLast4: e.target.value
                              .replace(/\s+/g, '')
                              .slice(-4),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      IFSC Code
                    </label>
                    <input
                      type="text"
                      value={editingEmp.salary.ifscCode ?? ''}
                      placeholder="e.g. HDFC0001234"
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            ifscCode: e.target.value.toUpperCase(),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono uppercase border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Bank Branch
                    </label>
                    <input
                      type="text"
                      value={editingEmp.salary.bankBranch ?? ''}
                      placeholder="e.g. Indiranagar, Bengaluru"
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            bankBranch: e.target.value,
                          },
                        })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Account Type / UPI ID
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={editingEmp.salary.accountType || 'SALARY'}
                        onChange={(e) =>
                          setEditingEmp({
                            ...editingEmp,
                            salary: {
                              ...editingEmp.salary!,
                              accountType: e.target.value as
                                | 'SALARY'
                                | 'SAVINGS'
                                | 'CURRENT',
                            },
                          })
                        }
                        className="w-full px-2 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="SALARY">Salary</option>
                        <option value="SAVINGS">Savings</option>
                        <option value="CURRENT">Current</option>
                      </select>
                      <input
                        type="text"
                        value={editingEmp.salary.upiId ?? ''}
                        placeholder="UPI ID"
                        onChange={(e) =>
                          setEditingEmp({
                            ...editingEmp,
                            salary: {
                              ...editingEmp.salary!,
                              upiId: e.target.value,
                            },
                          })
                        }
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Basic Salary ({editingEmp.salary.currency})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingEmp.salary.basic}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            basic: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      HRA ({editingEmp.salary.currency})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingEmp.salary.hra}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            hra: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Medical Allowance
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingEmp.salary.medicalAllowance ?? 0}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            medicalAllowance: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Conveyance Allowance
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingEmp.salary.conveyance}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            conveyance: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Special Allowance
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingEmp.salary.specialAllowance}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            specialAllowance: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      OT Allowance
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingEmp.salary.overtimeAllowance ?? 0}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            overtimeAllowance: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Internet Allowance
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingEmp.salary.internetAllowance ?? 0}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            internetAllowance: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      PF Deduction
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingEmp.salary.pfDeduction}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            pfDeduction: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      TDS Deduction
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingEmp.salary.tds}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            tds: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Medical Insurance Deduction
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingEmp.salary.medicalInsuranceDeduction ?? 0}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            medicalInsuranceDeduction: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Other Deduction
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editingEmp.salary.otherDeduction ?? 0}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          salary: {
                            ...editingEmp.salary!,
                            otherDeduction: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              )}
            </div>

            {editingEmp.salary && (() => {
              const s = editingEmp.salary;
              const editGross =
                s.basic +
                s.hra +
                (s.medicalAllowance ?? 0) +
                s.conveyance +
                s.specialAllowance +
                (s.overtimeAllowance ?? 0) +
                (s.internetAllowance ?? 0);
              const editDed =
                s.pfDeduction +
                s.professionalTax +
                s.tds +
                (s.medicalInsuranceDeduction ?? 0) +
                (s.otherDeduction ?? 0);
              return (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums">
                  <span className="text-slate-600">
                    Gross: <strong className="text-slate-900">{formatCurrency(editGross, s.currency)}</strong>
                  </span>
                  <span className="text-slate-600">
                    Deductions: <strong className="text-red-700">{formatCurrency(editDed, s.currency)}</strong>
                  </span>
                  <span className="text-slate-600">
                    Net Pay: <strong className="text-teal-700">{formatCurrency(editGross - editDed, s.currency)}</strong>
                  </span>
                </div>
              );
            })()}

            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={editingEmp.isWfhExempt}
                onChange={(e) =>
                  setEditingEmp({ ...editingEmp, isWfhExempt: e.target.checked })
                }
                className="rounded border-slate-300 accent-teal-600"
              />
              Disable premises geofence check for this employee (Permanent WFH)
            </label>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3 text-xs">
              <label className="flex items-center gap-2 font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={Boolean(editingEmp.leaveOverride)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      const dept = departments.find(
                        (d) => d.name === editingEmp.department
                      );
                      const effLvl = (
                        editingEmp.level?.trim() ||
                        dept?.level ||
                        ''
                      ).toLowerCase();
                      const pol = levelLeavePolicies.find(
                        (p) => p.level.trim().toLowerCase() === effLvl
                      );
                      setEditingEmp({
                        ...editingEmp,
                        leaveOverride: {
                          casualTotal: pol?.casualTotal ?? 12,
                          sickTotal: pol?.sickTotal ?? 8,
                          earnedTotal: pol?.earnedTotal ?? 15,
                        },
                      });
                    } else {
                      setEditingEmp({ ...editingEmp, leaveOverride: null });
                    }
                  }}
                  className="rounded border-slate-300 accent-teal-600"
                />
                Override level-based leave balances for this employee
              </label>

              {editingEmp.leaveOverride && (
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Casual Days
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={editingEmp.leaveOverride.casualTotal}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          leaveOverride: {
                            ...editingEmp.leaveOverride!,
                            casualTotal: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Sick Days
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={editingEmp.leaveOverride.sickTotal}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          leaveOverride: {
                            ...editingEmp.leaveOverride!,
                            sickTotal: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Earned Days
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={editingEmp.leaveOverride.earnedTotal}
                      onChange={(e) =>
                        setEditingEmp({
                          ...editingEmp,
                          leaveOverride: {
                            ...editingEmp.leaveOverride!,
                            earnedTotal: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingEmp(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#081116] hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Org Department Modal */}
      {editingDept && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditDept}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Edit Org Department
              </h3>
              <button
                type="button"
                onClick={() => setEditingDept(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Department Name <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editingDept.name}
                  onChange={(e) =>
                    setEditingDept({ ...editingDept, name: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Code <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editingDept.code}
                  onChange={(e) =>
                    setEditingDept({ ...editingDept, code: e.target.value })
                  }
                  className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="col-span-3 sm:col-span-1">
                <label className="block font-medium text-slate-700 mb-1">
                  Level <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editingDept.level}
                  onChange={(e) =>
                    setEditingDept({ ...editingDept, level: e.target.value })
                  }
                  placeholder="e.g. Level 4"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="col-span-3 sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">
                  Wing <span className="text-slate-400">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={editingDept.wing}
                  onChange={(e) =>
                    setEditingDept({ ...editingDept, wing: e.target.value })
                  }
                  placeholder="Leave blank if not applicable"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="col-span-3">
                <label className="block font-medium text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={editingDept.description}
                  onChange={(e) =>
                    setEditingDept({
                      ...editingDept,
                      description: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingDept(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                Save Department
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reset Employee Password Modal (Admin-Only) */}
      {pwdTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetPassword}
            className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Set Password · {pwdTarget.employeeCode}
              </h3>
              <button
                type="button"
                onClick={() => setPwdTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Assign a new login password for{' '}
              <span className="font-semibold text-slate-900">
                {pwdTarget.fullName}
              </span>
              .
            </p>
            <div className="relative">
              <input
                type={showResetPwd ? 'text' : 'password'}
                required
                minLength={8}
                placeholder="Min 8 chars (letters & numbers)"
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                className="w-full px-3 py-2 pr-9 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => setShowResetPwd((v) => !v)}
                aria-label={showResetPwd ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showResetPwd ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPwdTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                Update Password
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Remove Employee Confirmation Modal */}
      {removeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Remove Employee
              </h3>
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Remove{' '}
              <span className="font-semibold text-slate-900">
                {removeTarget.fullName}
              </span>{' '}
              (<span className="font-mono">{removeTarget.employeeCode}</span>) from
              the company portal? Their login access will be revoked and assigned
              company assets will be returned to available inventory.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                disabled={removingEmp}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRemoveEmployee}
                disabled={removingEmp}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {removingEmp ? 'Removing...' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin / Accountant Standard Income Tax & Salary Slip Workspace */}
      {taxPayrollEmp && (
        <AdminTaxPayrollModal
          token={token}
          employee={taxPayrollEmp}
          settings={settings}
          onClose={() => setTaxPayrollEmp(null)}
          onSaved={(msg) => {
            setTaxPayrollEmp(null);
            setFeedback({ type: 'ok', text: msg });
            onRefresh();
          }}
        />
      )}
    </div>
  );
};
