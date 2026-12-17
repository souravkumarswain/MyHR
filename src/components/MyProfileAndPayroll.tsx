import React, { useState } from 'react';
import {
  Building2,
  CreditCard,
  Download,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import type { OfficeSettings, PrivateEmployee } from '../types';
import { formatCurrency } from '../lib/api';
import { downloadSalarySlipPdf } from '../lib/payslipPdf';

interface MyProfileAndPayrollProps {
  user: PrivateEmployee;
  settings: OfficeSettings;
}

export const MyProfileAndPayroll: React.FC<MyProfileAndPayrollProps> = ({
  user,
  settings,
}) => {
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [slipMonth, setSlipMonth] = useState(defaultMonth);

  const sal = user.salary;
  const gross = sal
    ? sal.basic +
      sal.hra +
      sal.conveyance +
      sal.specialAllowance +
      (sal.medicalAllowance ?? 0) +
      (sal.overtimeAllowance ?? 0) +
      (sal.internetAllowance ?? 0)
    : 0;
  const deductions = sal
    ? sal.pfDeduction +
      sal.professionalTax +
      sal.tds +
      (sal.medicalInsuranceDeduction ?? 0) +
      (sal.otherDeduction ?? 0)
    : 0;
  const netPay = gross - deductions;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            My Profile & Payroll
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Official details shared with {settings.companyName}, compensation
            breakdown, and downloadable PDF salary slips.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 bg-white border border-slate-200 px-3 py-2 rounded-lg">
          <Lock className="w-3.5 h-3.5 text-slate-400" />
          <span>Profile & password edits are managed by Admin</span>
        </div>
      </div>

      {/* Top Profile Identity Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <img
            src={user.avatarUrl}
            alt={user.fullName}
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-full object-cover border border-slate-200 shrink-0"
          />
          <div>
            <p className="text-xs font-mono text-teal-600 font-semibold">
              {user.employeeCode} · {user.role}
            </p>
            <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
              {user.fullName}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {user.designation} · {user.department} · Joined {user.joiningDate}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs border-t md:border-t-0 pt-4 md:pt-0 border-slate-100">
          <div>
            <p className="text-slate-400">Reporting Manager</p>
            <p className="font-semibold text-slate-900 mt-0.5">
              {user.reportingManagerName}
            </p>
          </div>
          <div>
            <p className="text-slate-400">Work Mode</p>
            <p className="font-semibold text-slate-900 mt-0.5">
              {user.workMode} {user.isWfhExempt ? '(WFH Exempt)' : ''}
            </p>
          </div>
          <div>
            <p className="text-slate-400">Shift Schedule</p>
            <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
              {user.shiftStartTime} – {user.shiftEndTime}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Shared Personal & Emergency Information */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <User className="w-4 h-4 text-teal-600" />
            Details Shared With Company
          </h3>

          <div className="space-y-3.5 text-xs">
            <div>
              <p className="text-slate-400">Official Email</p>
              <p className="font-medium text-slate-900 mt-0.5 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                {user.email}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Personal Email</p>
              <p className="font-medium text-slate-900 mt-0.5">
                {user.personalEmail}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Phone Number</p>
              <p className="font-medium text-slate-900 mt-0.5 flex items-center gap-1.5 tabular-nums">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                {user.phone}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Office Branch</p>
              <p className="font-medium text-slate-900 mt-0.5 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                {user.officeBranch}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Residential Address</p>
              <p className="font-medium text-slate-900 mt-0.5 flex items-start gap-1.5 leading-relaxed">
                <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                <span>{user.address}</span>
              </p>
            </div>
            <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-3">
              <div>
                <p className="text-slate-400">PAN Number</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5">
                  {user.panNumber || sal?.panMasked || 'Not on file'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Aadhaar Number</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {user.aadhaarNumber
                    ? `•••• •••• ${user.aadhaarNumber.slice(-4)}`
                    : 'Not on file'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">UAN Number</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {sal?.uanNumber || 'Not assigned'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Blood Group</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {user.bloodGroup}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-slate-400">Emergency Contact</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {user.emergencyContactName}{' '}
                  <span className="font-normal text-slate-500 tabular-nums">
                    ({user.emergencyContactPhone})
                  </span>
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Compensation Breakdown & Salary Slip Download */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-teal-600" />
                Monthly Salary Details & Payslip
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Visible strictly to you and Company Admin
              </p>
            </div>

            {sal && (
              <div className="flex items-center gap-2">
                <input
                  type="month"
                  value={slipMonth}
                  onChange={(e) => setSlipMonth(e.target.value)}
                  className="px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="button"
                  onClick={() => downloadSalarySlipPdf(user, settings, slipMonth)}
                  className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download Salary Slip
                </button>
              </div>
            )}
          </div>

          {sal ? (
            <div className="mt-5 space-y-6">
              {/* Net Take Home Banner */}
              <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-400">Net Monthly Take-Home</p>
                  <p className="font-display text-2xl font-bold mt-0.5 tabular-nums">
                    {formatCurrency(netPay, sal.currency)}
                  </p>
                </div>
                <div className="text-xs text-slate-300 space-y-0.5 sm:text-right">
                  <p>
                    {sal.bankName} · Acct •••• {sal.accountLast4}
                  </p>
                  <p className="font-mono text-slate-400">
                    PAN {user.panNumber || sal.panMasked} · UAN {sal.uanNumber || '—'}
                    {user.aadhaarNumber
                      ? ` · Aadhaar •••• ${user.aadhaarNumber.slice(-4)}`
                      : ''}
                  </p>
                </div>
              </div>

              {/* Earnings vs Deductions Table */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                    Earnings
                  </h4>
                  <div className="space-y-2.5 text-xs">
                    {(
                      [
                        ['Basic Salary', sal.basic],
                        ['House Rent Allowance (HRA)', sal.hra],
                        ['Medical Allowance', sal.medicalAllowance ?? 0],
                        ['Conveyance Allowance', sal.conveyance],
                        ['Special Allowance', sal.specialAllowance],
                        ['Overtime (OT) Allowance', sal.overtimeAllowance ?? 0],
                        ['Internet Allowance', sal.internetAllowance ?? 0],
                      ] as [string, number][]
                    ).map(([label, val]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between py-1.5 border-b border-slate-100"
                      >
                        <span className="text-slate-600">{label}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(val, sal.currency)}
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between pt-2 font-semibold text-slate-900">
                      <span>Gross Earnings</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(gross, sal.currency)}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                    Deductions
                  </h4>
                  <div className="space-y-2.5 text-xs">
                    {(
                      [
                        ['Provident Fund (PF)', sal.pfDeduction],
                        ['Professional Tax', sal.professionalTax],
                        ['Income Tax (TDS)', sal.tds],
                        ['Medical Insurance', sal.medicalInsuranceDeduction ?? 0],
                        [
                          sal.otherDeductionNote
                            ? `Other (${sal.otherDeductionNote})`
                            : 'Other Deductions',
                          sal.otherDeduction ?? 0,
                        ],
                      ] as [string, number][]
                    ).map(([label, val]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between py-1.5 border-b border-slate-100"
                      >
                        <span className="text-slate-600">{label}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatCurrency(val, sal.currency)}
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between pt-2 font-semibold text-red-700">
                      <span>Total Deductions</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(deductions, sal.currency)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-10 text-center">
              Payroll structure has not been assigned yet. Contact Admin.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
