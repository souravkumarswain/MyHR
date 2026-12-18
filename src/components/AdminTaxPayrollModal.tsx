import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import type {
  AttendanceRecord,
  LeaveRequest,
  OfficeSettings,
  PrivateEmployee,
  SalaryStructure,
  TaxProfile,
  TaxRegime,
  TaxSeniority,
} from '../types';
import { apiFetch } from '../lib/api';
import {
  computePayrollAndTaxStatement,
  defaultTaxProfile,
  formatAmountIN,
  getFinancialYearInfo,
} from '../lib/payrollTaxEngine';
import {
  downloadSalarySlipPdf,
  downloadTaxComputationPdf,
} from '../lib/payslipPdf';
import {
  IncomeTaxComputationSheet,
  SalaryDetailsSlipCard,
} from './SalarySlipStatementView';

interface AdminTaxPayrollModalProps {
  token: string;
  employee: PrivateEmployee;
  settings: OfficeSettings;
  onClose: () => void;
  onSaved: (message: string) => void;
}

type ModalTab = 'PAYSLIP_VARS' | 'EXEMPTIONS' | 'CHAP6A_TDS' | 'PREVIEW';

export const AdminTaxPayrollModal: React.FC<AdminTaxPayrollModalProps> = ({
  token,
  employee,
  settings,
  onClose,
  onSaved,
}) => {
  const now = new Date();
  const [slipMonth, setSlipMonth] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  );
  const [activeTab, setActiveTab] = useState<ModalTab>('PAYSLIP_VARS');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [empAttendance, setEmpAttendance] = useState<AttendanceRecord[]>([]);
  const [empLeaves, setEmpLeaves] = useState<LeaveRequest[]>([]);

  const baseSal: SalaryStructure = employee.salary ?? {
    basic: 50000,
    hra: 20000,
    medicalAllowance: 0,
    conveyance: 2500,
    specialAllowance: 15000,
    overtimeAllowance: 0,
    internetAllowance: 0,
    pfDeduction: 6000,
    professionalTax: 200,
    tds: 0,
    medicalInsuranceDeduction: 0,
    otherDeduction: 0,
    otherDeductionNote: '',
    bankName: '',
    accountLast4: '',
    panMasked: employee.panNumber || '',
    uanNumber: '',
    currency: 'INR',
  };

  const [salDraft, setSalDraft] = useState({
    basic: baseSal.basic,
    hra: baseSal.hra,
    medicalAllowance: baseSal.medicalAllowance ?? 0,
    conveyance: baseSal.conveyance,
    specialAllowance: baseSal.specialAllowance,
    overtimeAllowance: baseSal.overtimeAllowance ?? 0,
    internetAllowance: baseSal.internetAllowance ?? 0,
    pfDeduction: baseSal.pfDeduction,
    professionalTax: baseSal.professionalTax,
    tds: baseSal.tds,
    medicalInsuranceDeduction: baseSal.medicalInsuranceDeduction ?? 0,
    otherDeduction: baseSal.otherDeduction ?? 0,
    otherDeductionNote: baseSal.otherDeductionNote ?? '',
  });

  const [taxDraft, setTaxDraft] = useState<Required<TaxProfile>>(() =>
    defaultTaxProfile(employee.salary)
  );

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [attRes, lvRes] = await Promise.all([
          apiFetch<{ records: AttendanceRecord[] }>(
            `/api/attendance?employeeId=${encodeURIComponent(employee.id)}`,
            token
          ),
          apiFetch<{ leaves: LeaveRequest[] }>('/api/leaves', token),
        ]);
        if (!active) return;
        setEmpAttendance(attRes.records || []);
        setEmpLeaves(
          (lvRes.leaves || []).filter((l) => l.employeeId === employee.id)
        );
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not load attendance & leave history for payroll calculation.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [employee.id, token]);

  const draftEmployee: PrivateEmployee = useMemo(
    () => ({
      ...employee,
      salary: {
        ...baseSal,
        ...salDraft,
        taxProfile: taxDraft,
      },
    }),
    [employee, baseSal, salDraft, taxDraft]
  );

  const liveStatement = useMemo(
    () =>
      computePayrollAndTaxStatement({
        employee: draftEmployee,
        slipMonth,
        attendance: empAttendance,
        leaves: empLeaves,
      }),
    [draftEmployee, slipMonth, empAttendance, empLeaves]
  );

  const fyInfo = useMemo(() => getFinancialYearInfo(slipMonth), [slipMonth]);
  const monthAttOverride = taxDraft.monthlyAttendanceOverrides[slipMonth] || {};

  const updateNum = (field: keyof TaxProfile, val: string) => {
    const parsed = Number(val);
    setTaxDraft((prev) => ({
      ...prev,
      [field]: Number.isFinite(parsed) ? parsed : 0,
    }));
  };

  const handleSave = async () => {
    setError('');
    setSaving(true);
    try {
      await apiFetch(`/api/admin/employees/${employee.id}/tax-profile`, token, {
        method: 'PUT',
        body: JSON.stringify({
          month: slipMonth,
          taxProfile: taxDraft,
          salaryUpdates: salDraft,
        }),
      });
      onSaved(
        `Saved payroll & Income Tax Computation settings for ${employee.fullName} (${employee.employeeCode}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save tax profile.');
    } finally {
      setSaving(false);
    }
  };

  const tc = liveStatement?.taxComputation;
  const p = liveStatement?.payslip;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full p-5 sm:p-6 space-y-4 my-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <p className="text-[11px] font-mono font-semibold text-teal-700 uppercase tracking-wider flex items-center gap-1.5">
              <Calculator className="w-3.5 h-3.5" />
              Accountant &amp; Admin Payroll · {employee.employeeCode} · PAN{' '}
              {employee.panNumber || baseSal.panMasked || '—'}
            </p>
            <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
              Salary Slip &amp; Income Tax Computation · {employee.fullName}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="month"
              value={slipMonth}
              onChange={(e) => setSlipMonth(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
            />
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        {/* Quick Regime & Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Tax Regime ({fyInfo.fyLabel})
            </label>
            <select
              value={taxDraft.taxRegime}
              onChange={(e) =>
                setTaxDraft({
                  ...taxDraft,
                  taxRegime: e.target.value as TaxRegime,
                })
              }
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
            >
              <option value="NEW">New Regime (u/s 115BAC)</option>
              <option value="OLD">Old Regime</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Age / Seniority Category
            </label>
            <select
              value={taxDraft.seniority}
              onChange={(e) =>
                setTaxDraft({
                  ...taxDraft,
                  seniority: e.target.value as TaxSeniority,
                })
              }
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="GENERAL">Individual (&lt; 60 yrs)</option>
              <option value="SENIOR">Senior Citizen (60–79 yrs)</option>
              <option value="SUPER_SENIOR">Super Senior (80+ yrs)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Monthly TDS Mode
            </label>
            <select
              value={taxDraft.tdsMode}
              onChange={(e) =>
                setTaxDraft({
                  ...taxDraft,
                  tdsMode: e.target.value as 'AUTO' | 'MANUAL',
                })
              }
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="AUTO">Standard Auto-Computed</option>
              <option value="MANUAL">Manual Monthly Override</option>
            </select>
          </div>
          <div className="bg-white rounded-lg border border-slate-200 px-3 py-1.5">
            <p className="text-[10px] text-slate-500">
              Net Annual Tax Payable (Row 19)
            </p>
            <p className="font-mono text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
              ₹{formatAmountIN(tc?.netTaxPayable19 ?? 0)}
            </p>
          </div>
          <div className="bg-white rounded-lg border border-slate-200 px-3 py-1.5">
            <p className="text-[10px] text-slate-500">
              Month Net Pay ({liveStatement?.monthLabel})
            </p>
            <p className="font-mono text-sm font-bold text-teal-700 mt-0.5 tabular-nums">
              ₹{formatAmountIN(p?.netSalaryPayable ?? 0)}
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 text-xs">
          {(
            [
              ['PAYSLIP_VARS', '1. Monthly Pay & Attendance Days'],
              ['EXEMPTIONS', '2. Sec 17, Sec 10, Sec 19 & Other Income'],
              ['CHAP6A_TDS', '3. Chapter VI-A & Apr–Mar TDS'],
              ['PREVIEW', '4. Live Slip & Tax Sheet Preview'],
            ] as [ModalTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                activeTab === id
                  ? 'bg-[#081116] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Loading attendance records and leave history...
          </div>
        ) : (
          <>
            {/* Tab 1: Monthly Earnings, Deductions & Attendance Override */}
            {activeTab === 'PAYSLIP_VARS' && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-semibold text-slate-800 uppercase tracking-wider text-[11px]">
                      Attendance &amp; Working Days for {liveStatement?.monthLabel}
                    </h4>
                    {(monthAttOverride.totalWorkingDays !== undefined ||
                      monthAttOverride.lopDays !== undefined) && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...taxDraft.monthlyAttendanceOverrides };
                          delete next[slipMonth];
                          setTaxDraft({
                            ...taxDraft,
                            monthlyAttendanceOverrides: next,
                          });
                        }}
                        className="text-[11px] font-semibold text-teal-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reset to auto from attendance
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Total Working Days
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={31}
                        placeholder={String(p?.totalWorkingDays ?? 30)}
                        value={monthAttOverride.totalWorkingDays ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const next = { ...taxDraft.monthlyAttendanceOverrides };
                          const cur = { ...(next[slipMonth] || {}) };
                          if (raw === '') delete cur.totalWorkingDays;
                          else cur.totalWorkingDays = Number(raw);
                          next[slipMonth] = cur;
                          setTaxDraft({
                            ...taxDraft,
                            monthlyAttendanceOverrides: next,
                          });
                        }}
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Loss Of Pay (LOP) Days
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min={0}
                        max={31}
                        placeholder={String(p?.lossOfPayDays ?? 0)}
                        value={monthAttOverride.lopDays ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const next = { ...taxDraft.monthlyAttendanceOverrides };
                          const cur = { ...(next[slipMonth] || {}) };
                          if (raw === '') delete cur.lopDays;
                          else cur.lopDays = Number(raw);
                          next[slipMonth] = cur;
                          setTaxDraft({
                            ...taxDraft,
                            monthlyAttendanceOverrides: next,
                          });
                        }}
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-500 mb-1">
                        Actual Payable Days
                      </label>
                      <p className="px-3 py-2 font-mono font-semibold bg-white border border-slate-200 rounded-lg text-slate-900">
                        {p?.actualPayableDays.toFixed(1)}
                      </p>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-500 mb-1">
                        Days Payable
                      </label>
                      <p className="px-3 py-2 font-mono font-semibold bg-white border border-slate-200 rounded-lg text-slate-900">
                        {p?.daysPayable}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <h4 className="font-semibold text-slate-800 uppercase tracking-wider text-[11px]">
                    Monthly Earnings &amp; Contributions / Deductions (INR)
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {(
                      [
                        ['Basic', 'basic'],
                        ['HRA', 'hra'],
                        ['Medical Allowance', 'medicalAllowance'],
                        ['Conveyance Allowance', 'conveyance'],
                        ['Special Allowance', 'specialAllowance'],
                        ['Over Time (OT)', 'overtimeAllowance'],
                        ['Internet Allowance', 'internetAllowance'],
                        ['PF Employee', 'pfDeduction'],
                        ['Professional Tax', 'professionalTax'],
                        ['Medical Insurance Premium', 'medicalInsuranceDeduction'],
                        ['Other Deductions', 'otherDeduction'],
                      ] as Array<[string, keyof typeof salDraft]>
                    ).map(([label, key]) => (
                      <div key={key}>
                        <label className="block font-medium text-slate-700 mb-1">
                          {label}
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={salDraft[key] as number}
                          onChange={(e) =>
                            setSalDraft({
                              ...salDraft,
                              [key]: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                        />
                      </div>
                    ))}
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Other Deduction Note
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Canteen / Loan"
                        value={salDraft.otherDeductionNote}
                        onChange={(e) =>
                          setSalDraft({
                            ...salDraft,
                            otherDeductionNote: e.target.value,
                          })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Annual Bonus / Arrears u/s 17(1)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={taxDraft.annualBonusOrArrears}
                      onChange={(e) =>
                        updateNum('annualBonusOrArrears', e.target.value)
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Default Monthly TDS (Manual Mode)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      disabled={taxDraft.tdsMode !== 'MANUAL'}
                      value={salDraft.tds}
                      onChange={(e) =>
                        setSalDraft({
                          ...salDraft,
                          tds: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500"
                    />
                  </div>
                  <div className="flex flex-col justify-end">
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                      <span className="text-[10px] text-slate-500 block">
                        Applied TDS ({liveStatement?.monthLabel})
                      </span>
                      <span className="font-mono font-bold text-teal-700">
                        ₹{formatAmountIN(p?.tds ?? 0)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Sec 17, Sec 10, Sec 19, Other Income & Sec 89 */}
            {activeTab === 'EXEMPTIONS' && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <h4 className="font-semibold text-slate-800 uppercase tracking-wider text-[11px]">
                    1. Perquisites, Profits &amp; Previous Employer Income
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        1(b) Perquisites u/s 17(2)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.perquisites17_2}
                        onChange={(e) => updateNum('perquisites17_2', e.target.value)}
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        1(c) Profits in lieu u/s 17(3)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.profitsInLieu17_3}
                        onChange={(e) =>
                          updateNum('profitsInLieu17_3', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        1(e) Other Employer Salary
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.otherEmployerSalary1_e}
                        onChange={(e) =>
                          updateNum('otherEmployerSalary1_e', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Previous Employer TDS Paid
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.otherEmployerTdsPaid}
                        onChange={(e) =>
                          updateNum('otherEmployerTdsPaid', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <h4 className="font-semibold text-slate-800 uppercase tracking-wider text-[11px]">
                      2. Allowances Exempt Under Section 10
                    </h4>
                    {taxDraft.taxRegime === 'NEW' && (
                      <span className="text-[11px] text-amber-700">
                        Note: LTA 10(5) &amp; HRA 10(13A) are automatically ₹0 under New Regime
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        2(a) Travel Concession u/s 10(5)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.sec10_5_lta}
                        onChange={(e) => updateNum('sec10_5_lta', e.target.value)}
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        2(b) Gratuity u/s 10(10)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.sec10_10_gratuity}
                        onChange={(e) =>
                          updateNum('sec10_10_gratuity', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        2(c) Commuted Pension u/s 10(10A)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.sec10_10A_pension}
                        onChange={(e) =>
                          updateNum('sec10_10A_pension', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        2(d) Leave Encashment u/s 10(10AA)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.sec10_10AA_leaveEncashment}
                        onChange={(e) =>
                          updateNum('sec10_10AA_leaveEncashment', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        2(e) House Rent Allowance u/s 10(13A)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.sec10_13A_hra}
                        onChange={(e) => updateNum('sec10_13A_hra', e.target.value)}
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        2(f) Other Exemption u/s 10
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.sec10_other}
                        onChange={(e) => updateNum('sec10_other', e.target.value)}
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <h4 className="font-semibold text-slate-800 uppercase tracking-wider text-[11px]">
                    4, 7 &amp; 18 · Section 19, Other Income (Sec 392(2B)) &amp; Section 89 Relief
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        4(b) Entertainment Allowance u/s 19
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.sec19_entertainmentAllowance}
                        onChange={(e) =>
                          updateNum('sec19_entertainmentAllowance', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        4(c) Tax on Employment u/s 19 (Optional Override)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        placeholder={
                          taxDraft.taxRegime === 'OLD'
                            ? 'Auto from annual PT'
                            : '0.00 in New Regime'
                        }
                        value={taxDraft.sec19_professionalTax ?? ''}
                        onChange={(e) =>
                          setTaxDraft({
                            ...taxDraft,
                            sec19_professionalTax:
                              e.target.value === ''
                                ? null
                                : Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        18. Relief under Section 89
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.reliefSec89}
                        onChange={(e) => updateNum('reliefSec89', e.target.value)}
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        7(a) House Property Income / Loss (signed)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={taxDraft.otherIncomeHouseProperty7_a}
                        onChange={(e) =>
                          updateNum('otherIncomeHouseProperty7_a', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        7(b) Income under Other Sources
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.otherIncomeOtherSources7_b}
                        onChange={(e) =>
                          updateNum('otherIncomeOtherSources7_b', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Chapter VI-A & Apr-Mar Monthly TDS Schedule */}
            {activeTab === 'CHAP6A_TDS' && (
              <div className="space-y-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <h4 className="font-semibold text-slate-800 uppercase tracking-wider text-[11px]">
                      10. Chapter VI-A Deductions (Standard Statutory Caps Enforced Automatically)
                    </h4>
                    {taxDraft.taxRegime === 'NEW' && (
                      <span className="text-[11px] text-amber-700">
                        Under New Regime, only Employer NPS 10(f) u/s 124 / 80CCD(2) is deductible
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        10(a) LIC / PF / PPF / ELSS u/s 123
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.chap6A_123_licPfPpf}
                        onChange={(e) =>
                          updateNum('chap6A_123_licPfPpf', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        10(b) Pension Funds u/s 123
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.chap6A_123_pensionFund}
                        onChange={(e) =>
                          updateNum('chap6A_123_pensionFund', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        10(c) Taxpayer Pension Scheme u/s 124
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.chap6A_124_npsTaxpayer}
                        onChange={(e) =>
                          updateNum('chap6A_124_npsTaxpayer', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        10(e) Notified Pension u/s 124 (80CCD 1B)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.chap6A_124_npsNotified1B}
                        onChange={(e) =>
                          updateNum('chap6A_124_npsNotified1B', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        10(f) Employer Pension Contribution u/s 124
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.chap6A_124_npsEmployer}
                        onChange={(e) =>
                          updateNum('chap6A_124_npsEmployer', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        10(g) Health Insurance u/s 126 (80D)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.chap6A_126_healthInsurance}
                        onChange={(e) =>
                          updateNum('chap6A_126_healthInsurance', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        10(h) Higher Education Loan Interest u/s 129
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.chap6A_129_higherEduLoan}
                        onChange={(e) =>
                          updateNum('chap6A_129_higherEduLoan', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        10(i) Donations Gross u/s 133
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.chap6A_133_donationsGross}
                        onChange={(e) =>
                          updateNum('chap6A_133_donationsGross', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        10(i) Donations Deductible u/s 133
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.chap6A_133_donationsDeductible}
                        onChange={(e) =>
                          updateNum('chap6A_133_donationsDeductible', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        10(j) Savings Interest u/s 153 (80TTA/TTB)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.chap6A_153_savingsInterest}
                        onChange={(e) =>
                          updateNum('chap6A_153_savingsInterest', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        10(k) Other Chapter VI-A Deductions
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={taxDraft.chap6A_otherProvision}
                        onChange={(e) =>
                          updateNum('chap6A_otherProvision', e.target.value)
                        }
                        className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Monthly TDS Overrides Grid */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-slate-800 uppercase tracking-wider text-[11px]">
                        Monthly Tax Deductions ({fyInfo.fyLabel})
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Leave any month blank to auto-distribute Remaining Tax To Be Paid across active months.
                      </p>
                    </div>
                    {Object.keys(taxDraft.monthlyTdsOverrides).length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setTaxDraft({ ...taxDraft, monthlyTdsOverrides: {} })
                        }
                        className="text-[11px] font-semibold text-teal-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Clear all monthly overrides
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                    {fyInfo.months.map((m, idx) => {
                      const autoVal = tc?.monthlyTaxSchedule[idx]?.tdsAmount ?? 0;
                      const ov = taxDraft.monthlyTdsOverrides[m.monthStr];
                      return (
                        <div key={m.monthStr}>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            {m.label}
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            placeholder={formatAmountIN(autoVal)}
                            value={ov ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const next = { ...taxDraft.monthlyTdsOverrides };
                              if (raw === '') delete next[m.monthStr];
                              else next[m.monthStr] = Math.max(0, Number(raw) || 0);
                              setTaxDraft({
                                ...taxDraft,
                                monthlyTdsOverrides: next,
                              });
                            }}
                            className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 4: Live Preview */}
            {activeTab === 'PREVIEW' && liveStatement && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadSalarySlipPdf(
                        draftEmployee,
                        settings,
                        slipMonth,
                        liveStatement
                      )
                    }
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-teal-600" />
                    Download Salary Slip PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTaxComputationPdf(
                        draftEmployee,
                        settings,
                        liveStatement
                      )
                    }
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-teal-600" />
                    Download Tax Computation PDF
                  </button>
                </div>
                <SalaryDetailsSlipCard statement={liveStatement} />
                <IncomeTaxComputationSheet
                  employeeName={draftEmployee.fullName}
                  panNumber={
                    draftEmployee.panNumber ||
                    draftEmployee.salary?.panMasked ||
                    ''
                  }
                  statement={liveStatement}
                />
              </div>
            )}
          </>
        )}

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-200">
          <div className="text-[11px] text-slate-500">
            {tc && (
              <span>
                Taxable Income: <strong className="font-mono text-slate-800">₹{formatAmountIN(tc.totalTaxableIncome12)}</strong> · Net Tax: <strong className="font-mono text-slate-800">₹{formatAmountIN(tc.netTaxPayable19)}</strong> · Paid Till {liveStatement?.monthLabel}: <strong className="font-mono text-slate-800">₹{formatAmountIN(tc.taxPaidTillNow20)}</strong> · Remaining: <strong className="font-mono text-teal-700">₹{formatAmountIN(tc.remainingTaxToBePaid21)}</strong>
              </span>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || loading}
              onClick={handleSave}
              className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Payroll & Tax Settings'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
