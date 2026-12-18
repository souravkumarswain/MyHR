import type {
  AttendanceRecord,
  LeaveRequest,
  PrivateEmployee,
  SalaryStructure,
  TaxProfile,
  TaxRegime,
  TaxSeniority,
} from '../types.ts';

export const round2 = (n: number): number =>
  Math.round((Number(n) || 0) * 100) / 100;

export function formatAmountIN(n: number): string {
  const num = Number.isFinite(n) ? n : 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDaysClean(n: number, decimals = 1): string {
  const num = Number.isFinite(n) ? n : 0;
  return num.toFixed(decimals);
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitWords(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function threeDigitWords(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  if (rem > 0) parts.push(twoDigitWords(rem));
  return parts.join(' ');
}

/**
 * Converts a rupee amount into standard Indian English words (Crore / Lakh / Thousand).
 * Example: 82974 -> "Eighty Two Thousand Nine Hundred and Seventy Four Rupees only"
 */
export function numberToIndianWords(amount: number, currency = 'INR'): string {
  const whole = Math.max(0, Math.round(Number.isFinite(amount) ? amount : 0));
  const unitName = currency === 'INR' ? 'Rupees' : currency;
  if (whole === 0) return `Zero ${unitName} only`;

  const crore = Math.floor(whole / 10000000);
  const lakh = Math.floor((whole % 10000000) / 100000);
  const thousand = Math.floor((whole % 100000) / 1000);
  const rest = whole % 1000;

  const parts: string[] = [];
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

  return `${parts.join(' ')} ${unitName} only`;
}

export interface FinancialYearMonthMeta {
  monthStr: string; // YYYY-MM
  label: string; // e.g. "Apr 2026"
  shortLabel: string; // e.g. "Apr 2026"
  year: number;
  month: number; // 1..12
  daysInMonth: number;
}

export interface FinancialYearInfo {
  fyStartYear: number;
  fyEndYear: number;
  fyLabel: string; // e.g. "FY: 2026-2027"
  months: FinancialYearMonthMeta[];
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function getDaysInCalendarMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function getFinancialYearInfo(monthStr: string): FinancialYearInfo {
  const match = /^(\d{4})-(\d{2})$/.exec((monthStr || '').trim());
  const now = new Date();
  const year = match ? Number(match[1]) : now.getFullYear();
  const month = match ? Number(match[2]) : now.getMonth() + 1;

  const fyStartYear = month >= 4 ? year : year - 1;
  const fyEndYear = fyStartYear + 1;
  const months: FinancialYearMonthMeta[] = [];

  for (let i = 0; i < 12; i++) {
    const m = ((3 + i) % 12) + 1; // 4..12, then 1..3
    const y = m >= 4 ? fyStartYear : fyEndYear;
    const mStr = `${y}-${String(m).padStart(2, '0')}`;
    months.push({
      monthStr: mStr,
      label: `${MONTH_SHORT[m - 1]} ${y}`,
      shortLabel: `${MONTH_SHORT[m - 1]} ${y}`,
      year: y,
      month: m,
      daysInMonth: getDaysInCalendarMonth(y, m),
    });
  }

  return {
    fyStartYear,
    fyEndYear,
    fyLabel: `FY: ${fyStartYear}-${fyEndYear}`,
    months,
  };
}

export function defaultTaxProfile(sal?: SalaryStructure): Required<TaxProfile> {
  const tp = sal?.taxProfile || {};
  return {
    taxRegime: tp.taxRegime === 'OLD' ? 'OLD' : 'NEW',
    seniority:
      tp.seniority === 'SENIOR' || tp.seniority === 'SUPER_SENIOR'
        ? tp.seniority
        : 'GENERAL',
    tdsMode: tp.tdsMode === 'MANUAL' ? 'MANUAL' : 'AUTO',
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
    sec19_professionalTax:
      tp.sec19_professionalTax === null || tp.sec19_professionalTax === undefined
        ? null
        : Math.max(0, Number(tp.sec19_professionalTax)),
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
    monthlyAttendanceOverrides: tp.monthlyAttendanceOverrides || {},
  };
}

export interface MonthlyPayrollCalculation {
  monthStr: string;
  label: string;
  totalWorkingDays: number;
  actualPayableDays: number;
  lossOfPayDays: number;
  daysPayable: number;
  basic: number;
  hra: number;
  medicalAllowance: number;
  conveyance: number;
  specialAllowance: number;
  overtimeAllowance: number;
  internetAllowance: number;
  totalEarningsA: number;
  pfEmployee: number;
  totalContributionsB: number;
  tds: number;
  professionalTax: number;
  medicalInsurance: number;
  otherDeductions: number;
  otherDeductionNote: string;
  totalTaxesAndDeductionsC: number;
  exactNetPayable: number;
  netSalaryPayable: number;
  roundOff: number;
  netSalaryInWords: string;
}

export interface PayslipYtdTotals {
  basic: number;
  hra: number;
  medicalAllowance: number;
  conveyance: number;
  specialAllowance: number;
  overtimeAllowance: number;
  internetAllowance: number;
  totalEarningsA: number;
  pfEmployee: number;
  totalContributionsB: number;
  tds: number;
  professionalTax: number;
  medicalInsurance: number;
  otherDeductions: number;
  totalTaxesAndDeductionsC: number;
  netSalaryPayable: number;
}

export interface IncomeTaxComputationResult {
  fyLabel: string;
  fyStartYear: number;
  fyEndYear: number;
  regime: TaxRegime;
  seniority: TaxSeniority;
  tdsMode: 'AUTO' | 'MANUAL';
  // Section 1: Gross Salary
  sec17_1_salary: number; // 1(a)
  sec17_2_perquisites: number; // 1(b)
  sec17_3_profitsInLieu: number; // 1(c)
  grossSalaryCurrent1_d: number; // 1(d)
  otherEmployerSalary1_e: number; // 1(e)
  // Section 2: Allowances exempt u/s 10
  sec10_5_lta: number; // 2(a)
  sec10_10_gratuity: number; // 2(b)
  sec10_10A_pension: number; // 2(c)
  sec10_10AA_leaveEncashment: number; // 2(d)
  sec10_13A_hra: number; // 2(e)
  sec10_otherEntered: number; // 2(f)
  sec10_otherTotal: number; // 2(g)
  sec10_totalExemption2_h: number; // 2(h)
  // Section 3
  totalSalaryFromCurrentEmployer3: number; // 3 = 1(d) - 2(h)
  // Section 4 & 5: Deductions u/s 19
  sec19_standardDeduction4_a: number; // 4(a)
  sec19_entertainmentAllowance4_b: number; // 4(b)
  sec19_taxOnEmployment4_c: number; // 4(c)
  totalDeductionsSec19_5: number; // 5 = 4(a)+4(b)+4(c)
  // Section 6
  incomeChargeableUnderSalaries6: number; // 6 = 3 + 1(e) - 5
  // Section 7 & 8: Other income u/s 392(2B)
  otherIncomeHouseProperty7_a: number; // 7(a)
  otherIncomeOtherSources7_b: number; // 7(b)
  totalOtherIncome8: number; // 8 = 7(a) + 7(b)
  // Section 9
  grossTotalIncome9: number; // 9 = 6 + 8
  // Section 10 & 11: Chapter VI-A
  chap6A: {
    s123_licPfPpf: { gross: number; deductible: number }; // 10(a)
    s123_pensionFund: { gross: number; deductible: number }; // 10(b)
    s124_npsTaxpayer: { gross: number; deductible: number }; // 10(c)
    s123_124_total: { gross: number; deductible: number }; // 10(d)
    s124_npsNotified1B: { gross: number; deductible: number }; // 10(e)
    s124_npsEmployer: { gross: number; deductible: number }; // 10(f)
    s126_healthInsurance: { gross: number; deductible: number }; // 10(g)
    s129_higherEduLoan: { gross: number; deductible: number }; // 10(h)
    s133_donations: { gross: number; qualifying: number; deductible: number }; // 10(i)
    s153_savingsInterest: { gross: number; deductible: number }; // 10(j)
    otherProvision: { gross: number; deductible: number }; // 10(k)
    otherTotal: { gross: number; qualifying: number; deductible: number }; // 10(l)
  };
  aggregateChap6A_11: number; // 11
  // Section 12-21
  totalTaxableIncome12: number; // 12 = 9 - 11
  roundedTaxableIncome: number; // Nearest ₹10 u/s 288A
  taxOnTotalIncome13: number; // 13
  rebateSec87A_14: number; // 14
  surcharge15: number; // 15
  healthAndEducationCess16: number; // 16
  taxPayable17: number; // 17 = 13 + 15 + 16 - 14
  reliefSec89_18: number; // 18
  netTaxPayable19: number; // 19 = 17 - 18
  taxPaidTillNow20: number; // 20
  remainingTaxToBePaid21: number; // 21 = max(0, 19 - 20)
  otherEmployerTdsPaid: number;
  monthlyTaxSchedule: Array<{
    monthStr: string;
    label: string;
    tdsAmount: number;
    isPaidTillSelectedMonth: boolean;
    isManualOverride: boolean;
  }>;
  slabBreakdown: Array<{ label: string; taxableInSlab: number; ratePct: number; tax: number }>;
  suggestedMonthlyTds: number;
}

export interface PayrollAndTaxStatement {
  slipMonth: string;
  monthLabel: string;
  currency: string;
  payslip: MonthlyPayrollCalculation;
  ytd: PayslipYtdTotals;
  taxComputation: IncomeTaxComputationResult;
  effectiveTaxProfile: Required<TaxProfile>;
}

function calculateNewRegimeSlabTax(income: number): {
  total: number;
  breakdown: Array<{ label: string; taxableInSlab: number; ratePct: number; tax: number }>;
} {
  const slabs: Array<{ from: number; to: number; rate: number; label: string }> = [
    { from: 0, to: 400000, rate: 0, label: 'Up to ₹4,00,000' },
    { from: 400000, to: 800000, rate: 0.05, label: '₹4,00,001 – ₹8,00,000' },
    { from: 800000, to: 1200000, rate: 0.1, label: '₹8,00,001 – ₹12,00,000' },
    { from: 1200000, to: 1600000, rate: 0.15, label: '₹12,00,001 – ₹16,00,000' },
    { from: 1600000, to: 2000000, rate: 0.2, label: '₹16,00,001 – ₹20,00,000' },
    { from: 2000000, to: 2400000, rate: 0.25, label: '₹20,00,001 – ₹24,00,000' },
    { from: 2400000, to: Infinity, rate: 0.3, label: 'Above ₹24,00,000' },
  ];
  let total = 0;
  const breakdown: Array<{
    label: string;
    taxableInSlab: number;
    ratePct: number;
    tax: number;
  }> = [];
  for (const s of slabs) {
    const taxableInSlab = Math.max(0, Math.min(income, s.to) - s.from);
    const tax = round2(taxableInSlab * s.rate);
    if (taxableInSlab > 0 || s.from === 0) {
      breakdown.push({
        label: s.label,
        taxableInSlab,
        ratePct: s.rate * 100,
        tax,
      });
    }
    total += tax;
  }
  return { total: Math.round(total), breakdown };
}

function calculateOldRegimeSlabTax(
  income: number,
  seniority: TaxSeniority
): {
  total: number;
  breakdown: Array<{ label: string; taxableInSlab: number; ratePct: number; tax: number }>;
} {
  const exemptLimit =
    seniority === 'SUPER_SENIOR' ? 500000 : seniority === 'SENIOR' ? 300000 : 250000;
  const slabs: Array<{ from: number; to: number; rate: number; label: string }> =
    exemptLimit >= 500000
      ? [
          { from: 0, to: 500000, rate: 0, label: 'Up to ₹5,00,000' },
          { from: 500000, to: 1000000, rate: 0.2, label: '₹5,00,001 – ₹10,00,000' },
          { from: 1000000, to: Infinity, rate: 0.3, label: 'Above ₹10,00,000' },
        ]
      : [
          {
            from: 0,
            to: exemptLimit,
            rate: 0,
            label: `Up to ₹${exemptLimit.toLocaleString('en-IN')}`,
          },
          {
            from: exemptLimit,
            to: 500000,
            rate: 0.05,
            label: `₹${(exemptLimit + 1).toLocaleString('en-IN')} – ₹5,00,000`,
          },
          { from: 500000, to: 1000000, rate: 0.2, label: '₹5,00,001 – ₹10,00,000' },
          { from: 1000000, to: Infinity, rate: 0.3, label: 'Above ₹10,00,000' },
        ];

  let total = 0;
  const breakdown: Array<{
    label: string;
    taxableInSlab: number;
    ratePct: number;
    tax: number;
  }> = [];
  for (const s of slabs) {
    const taxableInSlab = Math.max(0, Math.min(income, s.to) - s.from);
    const tax = round2(taxableInSlab * s.rate);
    if (taxableInSlab > 0 || s.from === 0) {
      breakdown.push({
        label: s.label,
        taxableInSlab,
        ratePct: s.rate * 100,
        tax,
      });
    }
    total += tax;
  }
  return { total: Math.round(total), breakdown };
}

function calculateSurchargeWithMarginalRelief(
  income: number,
  taxAfterRebate: number,
  regime: TaxRegime,
  seniority: TaxSeniority
): number {
  if (income <= 5000000 || taxAfterRebate <= 0) return 0;

  const tiers = [
    { threshold: 5000000, rate: 0.1 },
    { threshold: 10000000, rate: 0.15 },
    { threshold: 20000000, rate: 0.25 },
    { threshold: 50000000, rate: regime === 'NEW' ? 0.25 : 0.37 },
  ];

  let activeTier = tiers[0];
  for (const t of tiers) {
    if (income > t.threshold) activeTier = t;
  }

  const rawSurcharge = Math.round(taxAfterRebate * activeTier.rate);
  const thresholdTaxBase =
    regime === 'NEW'
      ? calculateNewRegimeSlabTax(activeTier.threshold).total
      : calculateOldRegimeSlabTax(activeTier.threshold, seniority).total;
  const prevTierRate =
    activeTier.threshold === 5000000
      ? 0
      : activeTier.threshold === 10000000
      ? 0.1
      : activeTier.threshold === 20000000
      ? 0.15
      : 0.25;
  const thresholdTaxWithPrevSurcharge = Math.round(
    thresholdTaxBase * (1 + prevTierRate)
  );
  const maxAllowedTaxPlusSurcharge =
    thresholdTaxWithPrevSurcharge + (income - activeTier.threshold);
  const cappedTotal = Math.min(
    taxAfterRebate + rawSurcharge,
    maxAllowedTaxPlusSurcharge
  );
  return Math.max(0, Math.round(cappedTotal - taxAfterRebate));
}

function computeMonthUnpaidAndAbsentDays(
  monthStr: string,
  joiningDate: string,
  daysInMonth: number,
  attendance: AttendanceRecord[],
  leaves: LeaveRequest[],
  override?: { totalWorkingDays?: number; lopDays?: number }
): {
  totalWorkingDays: number;
  actualPayableDays: number;
  lossOfPayDays: number;
  daysPayable: number;
} {
  const totalWorkingDays =
    override?.totalWorkingDays !== undefined &&
    Number.isFinite(override.totalWorkingDays) &&
    override.totalWorkingDays > 0
      ? round2(override.totalWorkingDays)
      : daysInMonth;

  // Check if employee had not joined yet in this month
  const joinMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((joiningDate || '').trim());
  const [mYear, mNum] = monthStr.split('-').map(Number);
  if (joinMatch) {
    const jYear = Number(joinMatch[1]);
    const jMonth = Number(joinMatch[2]);
    const jDay = Number(joinMatch[3]);
    if (jYear > mYear || (jYear === mYear && jMonth > mNum)) {
      return {
        totalWorkingDays,
        actualPayableDays: 0,
        lossOfPayDays: 0,
        daysPayable: 0,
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
  const approvedPaidLeaveDates = new Set<string>();

  for (const lv of leaves) {
    if (lv.status !== 'APPROVED') continue;
    const start = new Date(`${lv.startDate}T00:00:00`);
    const end = new Date(`${lv.endDate}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;
    const cur = new Date(start);
    while (cur <= end) {
      const y = cur.getFullYear();
      const m = cur.getMonth() + 1;
      if (y === mYear && m === mNum) {
        const iso = `${y}-${String(m).padStart(2, '0')}-${String(
          cur.getDate()
        ).padStart(2, '0')}`;
        if (lv.leaveType === 'UNPAID') {
          autoLopDays += lv.isHalfDay && lv.startDate === lv.endDate ? 0.5 : 1;
        } else {
          approvedPaidLeaveDates.add(iso);
        }
      }
      cur.setDate(cur.getDate() + 1);
    }
  }

  for (const att of attendance) {
    if (
      att.date.startsWith(`${monthStr}-`) &&
      att.status === 'ABSENT' &&
      !approvedPaidLeaveDates.has(att.date)
    ) {
      autoLopDays += 1;
    }
  }

  const lossOfPayDays =
    override?.lopDays !== undefined && Number.isFinite(override.lopDays)
      ? Math.max(0, round2(override.lopDays))
      : round2(autoLopDays);

  const actualPayableDays = Math.max(
    0,
    round2(totalWorkingDays - preJoinDays - lossOfPayDays)
  );
  const daysPayable = round2(actualPayableDays);

  return {
    totalWorkingDays,
    actualPayableDays,
    lossOfPayDays,
    daysPayable,
  };
}

export function computePayrollAndTaxStatement(params: {
  employee: Pick<PrivateEmployee, 'id' | 'joiningDate' | 'salary'>;
  slipMonth: string;
  attendance?: AttendanceRecord[];
  leaves?: LeaveRequest[];
}): PayrollAndTaxStatement | null {
  const { employee, slipMonth, attendance = [], leaves = [] } = params;
  const sal = employee.salary;
  if (!sal) return null;

  const tp = defaultTaxProfile(sal);
  const fyInfo = getFinancialYearInfo(slipMonth);
  const empAttendance = attendance.filter((a) => a.employeeId === employee.id);
  const empLeaves = leaves.filter((l) => l.employeeId === employee.id);

  // Step 1: Compute monthly base earnings, PF & non-TDS deductions for every FY month
  const baseMonthly = fyInfo.months.map((m) => {
    const dayStats = computeMonthUnpaidAndAbsentDays(
      m.monthStr,
      employee.joiningDate,
      m.daysInMonth,
      empAttendance,
      empLeaves,
      tp.monthlyAttendanceOverrides[m.monthStr]
    );
    const payRatio =
      dayStats.totalWorkingDays > 0
        ? dayStats.actualPayableDays / dayStats.totalWorkingDays
        : 0;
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
      basic +
        hra +
        medicalAllowance +
        conveyance +
        specialAllowance +
        overtimeAllowance +
        internetAllowance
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
      otherDeductions,
    };
  });

  // Step 2: Income Tax Computation for the Financial Year
  const sec17_1_salary = round2(
    baseMonthly.reduce((sum, m) => sum + m.totalEarningsA, 0) +
      tp.annualBonusOrArrears
  );
  const sec17_2_perquisites = round2(tp.perquisites17_2);
  const sec17_3_profitsInLieu = round2(tp.profitsInLieu17_3);
  const grossSalaryCurrent1_d = round2(
    sec17_1_salary + sec17_2_perquisites + sec17_3_profitsInLieu
  );
  const otherEmployerSalary1_e = round2(tp.otherEmployerSalary1_e);

  const isOld = tp.taxRegime === 'OLD';

  // Section 10 exemptions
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
      sec10_5_lta +
        sec10_10_gratuity +
        sec10_10A_pension +
        sec10_10AA_leaveEncashment +
        sec10_13A_hra +
        sec10_otherTotal
    )
  );

  const totalSalaryFromCurrentEmployer3 = Math.max(
    0,
    round2(grossSalaryCurrent1_d - sec10_totalExemption2_h)
  );
  const combinedGrossSalaryForStdDed = round2(
    totalSalaryFromCurrentEmployer3 + otherEmployerSalary1_e
  );

  // Section 19 deductions (Standard Deduction + Entertainment + Tax on Employment)
  const standardDeductionLimit = isOld ? 50000 : 75000;
  const sec19_standardDeduction4_a = Math.min(
    combinedGrossSalaryForStdDed,
    standardDeductionLimit
  );
  const sec19_entertainmentAllowance4_b = isOld
    ? round2(tp.sec19_entertainmentAllowance)
    : 0;

  const annualPtTotal = round2(
    baseMonthly.reduce((sum, m) => sum + m.professionalTax, 0)
  );
  const sec19_taxOnEmployment4_c = isOld
    ? round2(
        tp.sec19_professionalTax !== null
          ? tp.sec19_professionalTax
          : annualPtTotal
      )
    : 0;

  const totalDeductionsSec19_5 = Math.min(
    combinedGrossSalaryForStdDed,
    round2(
      sec19_standardDeduction4_a +
        sec19_entertainmentAllowance4_b +
        sec19_taxOnEmployment4_c
    )
  );

  const incomeChargeableUnderSalaries6 = Math.max(
    0,
    round2(combinedGrossSalaryForStdDed - totalDeductionsSec19_5)
  );

  // Section 7 & 8: Other income u/s 392(2B)
  // New Regime does not allow set-off of house property loss against salary income
  const rawHouseProp = round2(tp.otherIncomeHouseProperty7_a);
  const otherIncomeHouseProperty7_a = isOld
    ? Math.max(-200000, rawHouseProp)
    : Math.max(0, rawHouseProp);
  const otherIncomeOtherSources7_b = round2(tp.otherIncomeOtherSources7_b);
  const totalOtherIncome8 = round2(
    otherIncomeHouseProperty7_a + otherIncomeOtherSources7_b
  );
  const grossTotalIncome9 = Math.max(
    0,
    round2(incomeChargeableUnderSalaries6 + totalOtherIncome8)
  );

  // Section 10: Chapter VI-A Deductions
  const g123a = round2(tp.chap6A_123_licPfPpf);
  const g123b = round2(tp.chap6A_123_pensionFund);
  const g124c = round2(tp.chap6A_124_npsTaxpayer);
  const g124e = round2(tp.chap6A_124_npsNotified1B);
  const g124f = round2(tp.chap6A_124_npsEmployer);
  const g126g = round2(tp.chap6A_126_healthInsurance);
  const g129h = round2(tp.chap6A_129_higherEduLoan);
  const g133i = round2(tp.chap6A_133_donationsGross);
  const q133i = round2(
    tp.chap6A_133_donationsQualifying > 0
      ? tp.chap6A_133_donationsQualifying
      : g133i
  );
  const d133iRaw = round2(
    tp.chap6A_133_donationsDeductible > 0
      ? tp.chap6A_133_donationsDeductible
      : q133i
  );
  const g153j = round2(tp.chap6A_153_savingsInterest);
  const gOtherK = round2(tp.chap6A_otherProvision);

  // Under Old Regime, 123(80C) + 123(80CCC) + 124(80CCD(1)) share ₹1,50,000 ceiling
  let d123a = 0;
  let d123b = 0;
  let d124c = 0;
  if (isOld) {
    let rem150k = 150000;
    d123a = Math.min(g123a, rem150k);
    rem150k = Math.max(0, rem150k - d123a);
    d123b = Math.min(g123b, rem150k);
    rem150k = Math.max(0, rem150k - d123b);
    d124c = Math.min(g124c, rem150k);
  }
  const d123_124Total = round2(d123a + d123b + d124c);
  const g123_124Total = round2(g123a + g123b + g124c);

  const d124e = isOld ? Math.min(50000, g124e) : 0;
  // Employer NPS contribution (80CCD(2)) is deductible under BOTH New & Old regimes!
  const basicAnnual = round2(
    baseMonthly.reduce((sum, m) => sum + m.basic, 0)
  );
  const npsEmployerCap = round2(basicAnnual * (isOld ? 0.1 : 0.14));
  const d124f =
    npsEmployerCap > 0 ? Math.min(g124f, npsEmployerCap) : g124f;
  const d126g = isOld ? Math.min(100000, g126g) : 0;
  const d129h = isOld ? g129h : 0;
  const d133i = isOld ? d133iRaw : 0;
  const savingsCap =
    tp.seniority === 'SENIOR' || tp.seniority === 'SUPER_SENIOR' ? 50000 : 10000;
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
  // Section 288A: rounded off to nearest multiple of ₹10
  const roundedTaxableIncome = Math.round(totalTaxableIncome12 / 10) * 10;

  const slabResult = isOld
    ? calculateOldRegimeSlabTax(roundedTaxableIncome, tp.seniority)
    : calculateNewRegimeSlabTax(roundedTaxableIncome);
  const taxOnTotalIncome13 = slabResult.total;

  // Rebate u/s 87A (including marginal relief slightly above ₹12L under New Regime)
  let rebateSec87A_14 = 0;
  if (isOld) {
    if (roundedTaxableIncome <= 500000) {
      rebateSec87A_14 = Math.min(taxOnTotalIncome13, 12500);
    }
  } else {
    if (roundedTaxableIncome <= 1200000) {
      rebateSec87A_14 = Math.min(taxOnTotalIncome13, 60000);
    } else {
      const excessOver12L = roundedTaxableIncome - 1200000;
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

  // Step 3: Allocate Monthly TDS across Apr..Mar
  const activeMonths = baseMonthly.filter((m) => m.isActive);
  const overriddenActiveSum = activeMonths.reduce((sum, m) => {
    const ov = tp.monthlyTdsOverrides[m.monthStr];
    return ov !== undefined && Number.isFinite(ov) ? sum + Math.max(0, ov) : sum;
  }, 0);

  const unoverriddenActiveMonths = activeMonths.filter(
    (m) => tp.monthlyTdsOverrides[m.monthStr] === undefined
  );

  const remainingTaxForSchedule = Math.max(
    0,
    round2(netTaxPayable19 - tp.otherEmployerTdsPaid - overriddenActiveSum)
  );

  const autoMonthlyTdsMap = new Map<string, number>();
  if (tp.tdsMode === 'AUTO' && unoverriddenActiveMonths.length > 0) {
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
    const hasOverride =
      tp.monthlyTdsOverrides[m.monthStr] !== undefined &&
      Number.isFinite(tp.monthlyTdsOverrides[m.monthStr]);
    let tdsAmount = 0;
    if (m.isActive) {
      if (hasOverride) {
        tdsAmount = Math.max(0, round2(tp.monthlyTdsOverrides[m.monthStr]));
      } else if (tp.tdsMode === 'MANUAL') {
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
      isManualOverride: hasOverride || (tp.tdsMode === 'MANUAL' && m.isActive),
    };
  });

  const taxPaidTillNow20 = round2(
    tp.otherEmployerTdsPaid +
      monthlyTaxSchedule
        .filter((x) => x.isPaidTillSelectedMonth)
        .reduce((sum, x) => sum + x.tdsAmount, 0)
  );
  const remainingTaxToBePaid21 = Math.max(
    0,
    round2(netTaxPayable19 - taxPaidTillNow20)
  );

  // Step 4: Build full MonthlyPayrollCalculation for each FY month & selected slipMonth
  const fullMonthly: MonthlyPayrollCalculation[] = baseMonthly.map((m, i) => {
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
      otherDeductionNote: sal.otherDeductionNote || '',
      totalTaxesAndDeductionsC,
      exactNetPayable,
      netSalaryPayable,
      roundOff,
      netSalaryInWords: numberToIndianWords(netSalaryPayable, sal.currency),
    };
  });

  const selectedIdx = fullMonthly.findIndex((m) => m.monthStr === slipMonth);
  const payslip =
    selectedIdx >= 0
      ? fullMonthly[selectedIdx]
      : fullMonthly[fullMonthly.length - 1];

  // YTD: sum from FY start (Apr) through selected slipMonth
  const ytdMonths = fullMonthly.filter((m) => m.monthStr <= payslip.monthStr);
  const sumField = (fn: (m: MonthlyPayrollCalculation) => number) =>
    round2(ytdMonths.reduce((acc, m) => acc + fn(m), 0));

  const ytd: PayslipYtdTotals = {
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
    netSalaryPayable: sumField((m) => m.netSalaryPayable),
  };

  const suggestedMonthlyTds =
    activeMonths.length > 0
      ? Math.round(netTaxPayable19 / activeMonths.length)
      : 0;

  const [yNum, mNum] = slipMonth.split('-').map(Number);
  const monthLabel =
    yNum && mNum
      ? new Date(yNum, mNum - 1, 1).toLocaleDateString('en-US', {
          month: 'long',
          year: 'numeric',
        })
      : slipMonth;

  return {
    slipMonth,
    monthLabel,
    currency: sal.currency || 'INR',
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
          deductible: d133i,
        },
        s153_savingsInterest: { gross: g153j, deductible: d153j },
        otherProvision: { gross: gOtherK, deductible: dOtherK },
        otherTotal: {
          gross: gOtherK,
          qualifying: isOld ? gOtherK : 0,
          deductible: dOtherK,
        },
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
      suggestedMonthlyTds,
    },
    effectiveTaxProfile: tp,
  };
}
