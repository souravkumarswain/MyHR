import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';
import type { PayrollAndTaxStatement } from '../lib/payrollTaxEngine';
import { formatAmountIN, formatDaysClean } from '../lib/payrollTaxEngine';

interface SalaryDetailsSlipCardProps {
  statement: PayrollAndTaxStatement;
}

export const SalaryDetailsSlipCard: React.FC<SalaryDetailsSlipCardProps> = ({
  statement,
}) => {
  const { payslip, ytd, currency } = statement;
  const p = payslip;

  const earningsRows: Array<{ label: string; amt: number; ytdAmt: number }> = [
    { label: 'Basic', amt: p.basic, ytdAmt: ytd.basic },
    { label: 'HRA', amt: p.hra, ytdAmt: ytd.hra },
    {
      label: 'Medical Allowance',
      amt: p.medicalAllowance,
      ytdAmt: ytd.medicalAllowance,
    },
    {
      label: 'Conveyance Allowance',
      amt: p.conveyance,
      ytdAmt: ytd.conveyance,
    },
    {
      label: 'Special Allowance',
      amt: p.specialAllowance,
      ytdAmt: ytd.specialAllowance,
    },
    {
      label: 'Over Time (OT)',
      amt: p.overtimeAllowance,
      ytdAmt: ytd.overtimeAllowance,
    },
    ...(p.internetAllowance > 0 || ytd.internetAllowance > 0
      ? [
          {
            label: 'Internet Allowance',
            amt: p.internetAllowance,
            ytdAmt: ytd.internetAllowance,
          },
        ]
      : []),
  ];

  const taxDeductionRows: Array<{ label: string; amt: number; ytdAmt: number }> = [
    { label: 'Income Tax (TDS)', amt: p.tds, ytdAmt: ytd.tds },
    {
      label: 'Professional Tax',
      amt: p.professionalTax,
      ytdAmt: ytd.professionalTax,
    },
    {
      label: 'Medical Insurance Premium',
      amt: p.medicalInsurance,
      ytdAmt: ytd.medicalInsurance,
    },
    {
      label: p.otherDeductionNote
        ? `Other deductions (${p.otherDeductionNote})`
        : 'Other deductions',
      amt: p.otherDeductions,
      ytdAmt: ytd.otherDeductions,
    },
  ];

  return (
    <div className="bg-white border border-slate-300 rounded-xl overflow-hidden text-slate-900 min-w-0">
      {/* Header Bar */}
      <div className="px-3 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold tracking-wide text-slate-900 uppercase">
          SALARY DETAILS
        </h4>
        <span className="text-xs font-mono text-slate-500">
          {statement.monthLabel}
        </span>
      </div>

      {/* Days Summary Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 px-3 sm:px-5 py-4 border-b border-slate-200 text-xs">
        <div>
          <p className="text-slate-500 font-medium">Actual Payable Days</p>
          <p className="font-mono text-sm font-semibold text-slate-900 mt-1 tabular-nums">
            {formatDaysClean(p.actualPayableDays, 1)}
          </p>
        </div>
        <div>
          <p className="text-slate-500 font-medium">Total Working Days</p>
          <p className="font-mono text-sm font-semibold text-slate-900 mt-1 tabular-nums">
            {formatDaysClean(p.totalWorkingDays, 1)}
          </p>
        </div>
        <div>
          <p className="text-slate-500 font-medium">Loss Of Pay Days</p>
          <p className="font-mono text-sm font-semibold text-slate-900 mt-1 tabular-nums">
            {formatDaysClean(p.lossOfPayDays, 2)}
          </p>
        </div>
        <div>
          <p className="text-slate-500 font-medium">Days Payable</p>
          <p className="font-mono text-sm font-semibold text-slate-900 mt-1 tabular-nums">
            {Number.isInteger(p.daysPayable)
              ? p.daysPayable
              : formatDaysClean(p.daysPayable, 2)}
          </p>
        </div>
      </div>

      {/* Two-column Earnings vs Contributions + Taxes & Deductions */}
      <div className="grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-slate-200 text-[11px] sm:text-xs">
        {/* Left: EARNINGS */}
        <div className="p-3 sm:p-5 flex flex-col justify-between overflow-x-auto max-w-full min-w-0">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-900 uppercase tracking-wide">
                <th className="text-left pb-2.5 pr-2 sm:pr-3 font-bold">EARNINGS</th>
                <th className="text-right pb-2.5 pl-2 sm:pl-4 font-bold whitespace-nowrap">
                  Amount
                </th>
                <th className="text-right pb-2.5 pl-2.5 sm:pl-5 font-bold whitespace-nowrap">
                  YTD
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {earningsRows.map((row) => (
                <tr key={row.label}>
                  <td className="py-2 pr-2 sm:pr-3 text-slate-700 align-middle">
                    {row.label}
                  </td>
                  <td className="py-2 pl-2 sm:pl-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap align-middle">
                    {formatAmountIN(row.amt)}
                  </td>
                  <td className="py-2 pl-2.5 sm:pl-5 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap align-middle">
                    {formatAmountIN(row.ytdAmt)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 font-bold text-slate-900">
                <td className="pt-3 pr-2 sm:pr-3">Total Earnings (A)</td>
                <td className="pt-3 pl-2 sm:pl-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatAmountIN(p.totalEarningsA)}
                </td>
                <td className="pt-3 pl-2.5 sm:pl-5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatAmountIN(ytd.totalEarningsA)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Right: CONTRIBUTIONS + TAXES & DEDUCTIONS */}
        <div className="p-3 sm:p-5 space-y-5 overflow-x-auto max-w-full min-w-0">
          {/* Contributions */}
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-900 uppercase tracking-wide">
                <th className="text-left pb-2.5 pr-2 sm:pr-3 font-bold">
                  CONTRIBUTIONS
                </th>
                <th className="text-right pb-2.5 pl-2 sm:pl-4 font-bold whitespace-nowrap">
                  Amount
                </th>
                <th className="text-right pb-2.5 pl-2.5 sm:pl-5 font-bold whitespace-nowrap">
                  YTD
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-2 pr-2 sm:pr-3 text-slate-700">PF Employee</td>
                <td className="py-2 pl-2 sm:pl-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                  {formatAmountIN(p.pfEmployee)}
                </td>
                <td className="py-2 pl-2.5 sm:pl-5 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                  {formatAmountIN(ytd.pfEmployee)}
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 font-bold text-slate-900">
                <td className="pt-2.5 pr-2 sm:pr-3">Total Contributions (B)</td>
                <td className="pt-2.5 pl-2 sm:pl-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatAmountIN(p.totalContributionsB)}
                </td>
                <td className="pt-2.5 pl-2.5 sm:pl-5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatAmountIN(ytd.totalContributionsB)}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* Taxes & Deductions */}
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-900 uppercase tracking-wide">
                <th className="text-left pb-2.5 pr-2 sm:pr-3 font-bold">
                  TAXES &amp; DEDUCTIONS
                </th>
                <th className="text-right pb-2.5 pl-2 sm:pl-4 font-bold whitespace-nowrap">
                  Amount
                </th>
                <th className="text-right pb-2.5 pl-2.5 sm:pl-5 font-bold whitespace-nowrap">
                  YTD
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {taxDeductionRows.map((row) => (
                <tr key={row.label}>
                  <td className="py-2 pr-2 sm:pr-3 text-slate-700 align-middle">
                    {row.label}
                  </td>
                  <td className="py-2 pl-2 sm:pl-4 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap align-middle">
                    {formatAmountIN(row.amt)}
                  </td>
                  <td className="py-2 pl-2.5 sm:pl-5 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap align-middle">
                    {formatAmountIN(row.ytdAmt)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 font-bold text-slate-900">
                <td className="pt-2.5 pr-2 sm:pr-3">
                  Total Taxes &amp; Deductions (C)
                </td>
                <td className="pt-2.5 pl-2 sm:pl-4 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatAmountIN(p.totalTaxesAndDeductionsC)}
                </td>
                <td className="pt-2.5 pl-2.5 sm:pl-5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatAmountIN(ytd.totalTaxesAndDeductionsC)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Net Salary Payable Box */}
      <div className="mx-3 sm:mx-5 mb-4 p-3.5 sm:p-4 rounded-lg bg-slate-100 border border-slate-200 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <span className="font-semibold text-slate-800">
            Net Salary Payable ( A - B - C )
          </span>
          <div className="text-right">
            <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
              {formatAmountIN(p.netSalaryPayable)}
            </span>
            {Math.abs(p.roundOff) >= 0.005 && (
              <p className="text-[10px] font-mono text-slate-500">
                Exact: {formatAmountIN(p.exactNetPayable)} (Round-off:{' '}
                {p.roundOff >= 0 ? '+' : ''}
                {p.roundOff.toFixed(2)})
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
          <span className="text-slate-600 font-medium">Net Salary in words</span>
          <span className="font-semibold text-slate-900 sm:text-right break-words">
            {p.netSalaryInWords}
          </span>
        </div>
      </div>

      <p className="px-3 sm:px-5 pb-4 text-[11px] font-semibold italic text-slate-700">
        **Note : All amounts displayed in this payslip are in {currency}
      </p>
    </div>
  );
};

interface IncomeTaxComputationSheetProps {
  employeeName: string;
  panNumber: string;
  statement: PayrollAndTaxStatement;
}

export const IncomeTaxComputationSheet: React.FC<
  IncomeTaxComputationSheetProps
> = ({ employeeName, panNumber, statement }) => {
  const [showSlabMath, setShowSlabMath] = useState(false);
  const tc = statement.taxComputation;

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      <div className="bg-white border border-slate-400 text-slate-900 overflow-x-auto max-w-full">
        <div className="min-w-[680px]">
          {/* Title Row */}
          <div className="py-2 px-3 text-center font-bold text-sm border-b border-slate-400 bg-slate-50">
            Income Tax Computation
          </div>

          {/* Employee & PAN Header */}
          <div className="flex items-start justify-between px-3 py-2 border-b border-slate-400 text-xs">
            <div>
              <p className="font-bold text-slate-900">Employee Name</p>
              <p className="uppercase font-medium text-slate-800 mt-0.5">
                {employeeName}
              </p>
            </div>
            <div className="text-right">
              <p className="font-bold text-slate-900">PAN No. of Employee</p>
              <p className="font-mono font-medium text-slate-800 mt-0.5">
                {panNumber || 'Not Verified'}
              </p>
            </div>
          </div>

          {/* FY Subtitle */}
          <div className="py-1.5 px-3 border-b border-slate-400 flex items-center justify-between bg-slate-50/70">
            <span className="text-[11px] font-medium text-slate-600">
              Regime:{' '}
              <strong className="text-slate-900">
                {tc.regime === 'NEW'
                  ? 'New Tax Regime (u/s 115BAC)'
                  : 'Old Tax Regime'}
              </strong>{' '}
              · TDS Mode:{' '}
              <strong className="text-slate-900">
                {tc.tdsMode === 'AUTO'
                  ? 'Standard Auto-Computed'
                  : 'Accountant Override'}
              </strong>
            </span>
            <span className="text-xs font-bold text-slate-900">
              Details of salary and tax deduction ({tc.fyLabel})
            </span>
          </div>

          {/* Main Grid Table */}
          <table className="w-full border-collapse text-[11px] leading-snug">
            <tbody>
              {/* Section 1 */}
              <tr className="border-b border-slate-300 bg-slate-50/60">
                <td className="w-9 px-2 py-1 border-r border-slate-300 font-semibold">
                  1.
                </td>
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  Gross Salary
                </td>
                <td className="w-28 px-2 py-1 border-r border-slate-300" />
                <td className="w-28 px-2 py-1 border-r border-slate-300" />
                <td className="w-28 px-2 py-1" />
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (a)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Salary as per provisions contained in section 17(1)
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.sec17_1_salary)}
                </td>
                <td className="px-2 py-1" />
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (b)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Value of perquisites under section 17(2) (as per Form No.123,
                  wherever applicable)
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.sec17_2_perquisites)}
                </td>
                <td className="px-2 py-1" />
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (c)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Profits in lieu of salary under section 17(3) (as per Form
                  No.123, wherever applicable)
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.sec17_3_profitsInLieu)}
                </td>
                <td className="px-2 py-1" />
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (d)
                </td>
                <td className="px-2 py-1 border-r border-slate-300 font-medium">
                  Total
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 text-right font-mono font-semibold tabular-nums">
                  {formatAmountIN(tc.grossSalaryCurrent1_d)}
                </td>
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (e)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Reported total amount of salary received from other
                  employer(s)
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.otherEmployerSalary1_e)}
                </td>
              </tr>

              {/* Section 2 */}
              <tr className="border-b border-slate-300 bg-slate-50/60">
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  2.
                </td>
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  Less : Allowances to the extent exempt under section 10
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1" />
              </tr>
              {[
                ['(a)', 'Travel concession or assistance under section 10(5)', tc.sec10_5_lta],
                ['(b)', 'Death-cum-retirement gratuity under section 10(10)', tc.sec10_10_gratuity],
                ['(c)', 'Commuted value of pension under section 10(10A)', tc.sec10_10A_pension],
                [
                  '(d)',
                  'Cash equivalent of leave salary encashment under section 10(10AA)',
                  tc.sec10_10AA_leaveEncashment,
                ],
                ['(e)', 'House rent allowance under section 10(13A)', tc.sec10_13A_hra],
                ['(f)', 'Amount of any other exemption under section 10', tc.sec10_otherEntered],
                ['(g)', 'Total amount of any other exemption under section 10', tc.sec10_otherTotal],
              ].map(([idx, label, val]) => (
                <tr key={String(idx)} className="border-b border-slate-300">
                  <td className="px-2 py-1 border-r border-slate-300 text-center">
                    {idx}
                  </td>
                  <td className="px-2 py-1 border-r border-slate-300">{label}</td>
                  <td className="px-2 py-1 border-r border-slate-300" />
                  <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                    {formatAmountIN(Number(val))}
                  </td>
                  <td className="px-2 py-1" />
                </tr>
              ))}
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (h)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Total amount of exemption claimed under section 10
                  [2(a)+2(b)+2(c)+2(d)+2(e)+2(g)]
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.sec10_totalExemption2_h)}
                </td>
              </tr>

              {/* Section 3 */}
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  3.
                </td>
                <td className="px-2 py-1 border-r border-slate-300 font-medium">
                  Total amount of salary received from current employer
                  [1(d)-2(h)]
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 text-right font-mono font-semibold tabular-nums">
                  {formatAmountIN(tc.totalSalaryFromCurrentEmployer3)}
                </td>
              </tr>

              {/* Section 4 & 5 */}
              <tr className="border-b border-slate-300 bg-slate-50/60">
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  4.
                </td>
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  Less: Deductions under section 19
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1" />
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (a)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Standard deduction under section 19
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.sec19_standardDeduction4_a)}
                </td>
                <td className="px-2 py-1" />
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (b)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Entertainment allowance under section 19
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.sec19_entertainmentAllowance4_b)}
                </td>
                <td className="px-2 py-1" />
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (c)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Tax on employment under section 19
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.sec19_taxOnEmployment4_c)}
                </td>
                <td className="px-2 py-1" />
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  5.
                </td>
                <td className="px-2 py-1 border-r border-slate-300 font-medium">
                  Total amount of deductions under section 19 [4(a)+4(b)+4(c)]
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 text-right font-mono font-semibold tabular-nums">
                  {formatAmountIN(tc.totalDeductionsSec19_5)}
                </td>
              </tr>

              {/* Section 6 */}
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  6.
                </td>
                <td className="px-2 py-1 border-r border-slate-300 font-medium">
                  Income chargeable under the head &quot;Salaries&quot; [(3+1(e)-5]
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 text-right font-mono font-semibold tabular-nums">
                  {formatAmountIN(tc.incomeChargeableUnderSalaries6)}
                </td>
              </tr>

              {/* Section 7, 8, 9 */}
              <tr className="border-b border-slate-300 bg-slate-50/60">
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  7.
                </td>
                <td
                  colSpan={4}
                  className="px-2 py-1 font-semibold"
                >
                  Add: Any other income reported by the employee under as per
                  section 392 (2B)
                </td>
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (a)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Income (or admissible loss) from house property reported by
                  employee offered for TDS
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.otherIncomeHouseProperty7_a)}
                </td>
                <td className="px-2 py-1" />
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (b).
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Income under the head Other Sources offered for TDS
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.otherIncomeOtherSources7_b)}
                </td>
                <td className="px-2 py-1" />
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  8.
                </td>
                <td className="px-2 py-1 border-r border-slate-300 font-medium">
                  Total amount of other income reported by the employee
                  [7(a)+7(b)]
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.totalOtherIncome8)}
                </td>
              </tr>
              <tr className="border-b border-slate-300 bg-slate-50/40">
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  9.
                </td>
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  Gross total income (6+8)
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 text-right font-mono font-bold tabular-nums">
                  {formatAmountIN(tc.grossTotalIncome9)}
                </td>
              </tr>

              {/* Section 10: Chapter VI-A */}
              <tr className="border-b border-slate-300 bg-slate-50/60">
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  10.
                </td>
                <td colSpan={4} className="px-2 py-1 font-semibold">
                  Deductions under Chapter VI-A
                </td>
              </tr>
              <tr className="border-b border-slate-300 bg-slate-50">
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300 text-right font-bold">
                  Gross Amount
                </td>
                <td className="px-2 py-1 text-right font-bold">
                  Deductible Amount
                </td>
              </tr>
              {(
                [
                  [
                    '(a)',
                    'Deduction in respect of life insurance premia, contributions to provident fund etc. under section 123',
                    tc.chap6A.s123_licPfPpf,
                  ],
                  [
                    '(b)',
                    'Deduction in respect of contribution to certain pension funds under section 123',
                    tc.chap6A.s123_pensionFund,
                  ],
                  [
                    '(c)',
                    'Deduction in respect of contribution by taxpayer to pension scheme under section 124',
                    tc.chap6A.s124_npsTaxpayer,
                  ],
                  [
                    '(d)',
                    'Total deduction under section 123 and 124',
                    tc.chap6A.s123_124_total,
                  ],
                  [
                    '(e)',
                    'Deductions in respect of amount paid/deposited to notified pension scheme under section 124',
                    tc.chap6A.s124_npsNotified1B,
                  ],
                  [
                    '(f)',
                    'Deduction in respect of contribution by Employer to pension scheme under section 124',
                    tc.chap6A.s124_npsEmployer,
                  ],
                  [
                    '(g)',
                    'Deduction in respect of health insurance premia under section 126',
                    tc.chap6A.s126_healthInsurance,
                  ],
                  [
                    '(h)',
                    'Deduction in respect of interest on loan taken for higher education under section 129',
                    tc.chap6A.s129_higherEduLoan,
                  ],
                ] as Array<[string, string, { gross: number; deductible: number }]>
              ).map(([idx, label, pair]) => (
                <tr key={idx} className="border-b border-slate-300">
                  <td className="px-2 py-1 border-r border-slate-300 text-center">
                    {idx}
                  </td>
                  <td className="px-2 py-1 border-r border-slate-300">{label}</td>
                  <td className="px-2 py-1 border-r border-slate-300" />
                  <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                    {formatAmountIN(pair.gross)}
                  </td>
                  <td className="px-2 py-1 text-right font-mono tabular-nums">
                    {formatAmountIN(pair.deductible)}
                  </td>
                </tr>
              ))}

              {/* 10(i)-(l) Sub-header */}
              <tr className="border-b border-slate-300 bg-slate-50">
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300 text-right font-bold">
                  Gross Amount
                </td>
                <td className="px-2 py-1 border-r border-slate-300 text-right font-bold">
                  Qualifying Amount
                </td>
                <td className="px-2 py-1 text-right font-bold">
                  Deductible Amount
                </td>
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (i)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Total Deduction in respect of donations to certain funds,
                  charitable institutions, etc. under section 133
                </td>
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.chap6A.s133_donations.gross)}
                </td>
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.chap6A.s133_donations.qualifying)}
                </td>
                <td className="px-2 py-1 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.chap6A.s133_donations.deductible)}
                </td>
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (j)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Deduction in respect of interest on deposits in savings
                  account under section 153
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.chap6A.s153_savingsInterest.gross)}
                </td>
                <td className="px-2 py-1 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.chap6A.s153_savingsInterest.deductible)}
                </td>
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (k)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Amount deductible under any other provision(s) of Chapter VI-A
                </td>
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.chap6A.otherProvision.gross)}
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.chap6A.otherProvision.deductible)}
                </td>
              </tr>
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 text-center">
                  (l)
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Total of amount deductible under any other provision(s) of
                  Chapter VI-A
                </td>
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.chap6A.otherTotal.gross)}
                </td>
                <td className="px-2 py-1 border-r border-slate-300 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.chap6A.otherTotal.qualifying)}
                </td>
                <td className="px-2 py-1 text-right font-mono tabular-nums">
                  {formatAmountIN(tc.chap6A.otherTotal.deductible)}
                </td>
              </tr>

              {/* 11 through 21 */}
              <tr className="border-b border-slate-300">
                <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                  11.
                </td>
                <td className="px-2 py-1 border-r border-slate-300">
                  Aggregate of deductible amount under Chapter VI-A
                  [10(a)+10(b)+10(c)+10(e)+10(f)+10(g)+10(h)+10(i)+10(j)+10(l)]
                </td>
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 border-r border-slate-300" />
                <td className="px-2 py-1 text-right font-mono font-semibold tabular-nums">
                  {formatAmountIN(tc.aggregateChap6A_11)}
                </td>
              </tr>
              {[
                ['12.', 'Total taxable income (9-11)', tc.totalTaxableIncome12, true],
                ['13.', 'Tax on total income', tc.taxOnTotalIncome13, false],
                ['14.', 'Rebate under section 87A, if applicable', tc.rebateSec87A_14, false],
                ['15.', 'Surcharge, wherever applicable', tc.surcharge15, false],
                ['16.', 'Health and education cess', tc.healthAndEducationCess16, false],
                ['17.', 'Tax payable (13+15+16-14)', tc.taxPayable17, true],
                ['18.', 'Less: Relief under section 89 (attach details)', tc.reliefSec89_18, false],
                ['19.', 'Net tax payable (17-18)', tc.netTaxPayable19, true],
                ['20.', 'Tax Paid Till Now', tc.taxPaidTillNow20, false],
                ['21.', 'Remaining Tax To Be Paid', tc.remainingTaxToBePaid21, true],
              ].map(([num, label, val, bold]) => (
                <tr
                  key={String(num)}
                  className={`border-b border-slate-300 ${
                    bold ? 'bg-slate-50/50 font-semibold' : ''
                  }`}
                >
                  <td className="px-2 py-1 border-r border-slate-300 font-semibold">
                    {num}
                  </td>
                  <td
                    colSpan={3}
                    className="px-2 py-1 border-r border-slate-300"
                  >
                    {label}
                  </td>
                  <td className="px-2 py-1 text-right font-mono tabular-nums">
                    {formatAmountIN(Number(val))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Bottom Section: Tax Deductions Details (Apr - Mar) */}
          <div className="px-3 py-1.5 text-center font-bold text-xs border-b border-slate-300 bg-slate-50">
            Tax Deductions Details
          </div>
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-300">
                <th className="border-r border-slate-300 px-1.5 py-1 font-bold text-center">
                  Month
                </th>
                {tc.monthlyTaxSchedule.map((m) => (
                  <th
                    key={m.monthStr}
                    className="border-r last:border-r-0 border-slate-300 px-1 py-1 font-bold text-center whitespace-nowrap"
                  >
                    {m.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border-r border-slate-300 px-1.5 py-1 font-semibold text-center whitespace-nowrap">
                  Total Tax
                </td>
                {tc.monthlyTaxSchedule.map((m) => (
                  <td
                    key={`${m.monthStr}-val`}
                    className={`border-r last:border-r-0 border-slate-300 px-1 py-1 text-center font-mono tabular-nums ${
                      m.isManualOverride ? 'text-teal-700 font-semibold' : ''
                    }`}
                  >
                    {formatAmountIN(m.tdsAmount)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-[11px] italic text-slate-600">
        * This is computer generated statement, does not require signature.
      </p>

      {/* Transparent Tax Slab Breakdown */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
        <button
          type="button"
          onClick={() => setShowSlabMath((v) => !v)}
          className="w-full flex items-center justify-between text-left font-semibold text-slate-800 cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-teal-600" />
            Standard Slab Calculation Breakdown ({tc.regime === 'NEW' ? 'New Regime' : 'Old Regime'} · Rounded Income u/s 288A: ₹{tc.roundedTaxableIncome.toLocaleString('en-IN')})
          </span>
          {showSlabMath ? (
            <ChevronUp className="w-4 h-4 text-slate-500" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-500" />
          )}
        </button>

        {showSlabMath && (
          <div className="mt-3 pt-3 border-t border-slate-200 space-y-2">
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200">
                    <th className="py-1 text-left font-medium">Income Slab</th>
                    <th className="py-1 text-right font-medium">Rate</th>
                    <th className="py-1 text-right font-medium">Taxable in Slab</th>
                    <th className="py-1 text-right font-medium">Computed Tax</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {tc.slabBreakdown.map((s) => (
                    <tr key={s.label}>
                      <td className="py-1 text-slate-700">{s.label}</td>
                      <td className="py-1 text-right font-mono">{s.ratePct}%</td>
                      <td className="py-1 text-right font-mono tabular-nums">
                        ₹{formatAmountIN(s.taxableInSlab)}
                      </td>
                      <td className="py-1 text-right font-mono font-semibold tabular-nums">
                        ₹{formatAmountIN(s.tax)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200 text-[11px]">
              <div>
                <span className="text-slate-500">Tax on Income (13):</span>{' '}
                <strong className="font-mono">₹{formatAmountIN(tc.taxOnTotalIncome13)}</strong>
              </div>
              <div>
                <span className="text-slate-500">87A Rebate (14):</span>{' '}
                <strong className="font-mono text-emerald-700">
                  -₹{formatAmountIN(tc.rebateSec87A_14)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Surcharge + 4% Cess:</span>{' '}
                <strong className="font-mono">
                  ₹{formatAmountIN(tc.surcharge15 + tc.healthAndEducationCess16)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Suggested Monthly TDS:</span>{' '}
                <strong className="font-mono text-teal-700">
                  ₹{formatAmountIN(tc.suggestedMonthlyTds)}
                </strong>
              </div>
            </div>
            {tc.otherEmployerTdsPaid > 0 && (
              <p className="text-[11px] text-slate-600">
                Includes ₹{formatAmountIN(tc.otherEmployerTdsPaid)} TDS paid with
                previous employer in Row 20 (Tax Paid Till Now).
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
