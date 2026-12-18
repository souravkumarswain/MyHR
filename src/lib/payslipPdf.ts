import { jsPDF } from 'jspdf';
import type { OfficeSettings, PrivateEmployee } from '../types';
import type { PayrollAndTaxStatement } from './payrollTaxEngine';
import {
  computePayrollAndTaxStatement,
  formatAmountIN,
  formatDaysClean,
} from './payrollTaxEngine';

export function downloadSalarySlipPdf(
  employee: PrivateEmployee,
  settings: OfficeSettings,
  monthStr: string,
  statementOverride?: PayrollAndTaxStatement | null
): void {
  if (!employee.salary) return;
  const sal = employee.salary;
  const statement =
    statementOverride ??
    computePayrollAndTaxStatement({
      employee,
      slipMonth: monthStr,
    });
  if (!statement) return;

  const p = statement.payslip;
  const ytd = statement.ytd;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 82, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(settings.companyName, 36, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.text(settings.address, 36, 52);
  doc.text(`Salary Statement · ${statement.monthLabel}`, 36, 67);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text('PAYSLIP', pageW - 36, 38, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`Emp ID: ${employee.employeeCode}`, pageW - 36, 54, { align: 'right' });

  // Employee summary box
  doc.setDrawColor(215, 222, 230);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(36, 98, pageW - 72, 86, 4, 4, 'FD');

  doc.setFontSize(8.5);
  const leftPairs = [
    ['Employee Name', employee.fullName],
    ['Employee ID', employee.employeeCode],
    ['Department / Role', `${employee.department} · ${employee.designation}`],
  ];
  const rightPairs = [
    ['Pay Period', statement.monthLabel],
    [
      'Bank Account',
      sal.bankName
        ? `${sal.bankName}${sal.accountLast4 ? ` (•••• ${sal.accountLast4})` : ''}`
        : 'Pending Bank Update',
    ],
    [
      'PAN / UAN',
      `${employee.panNumber || sal.panMasked || '—'} / ${sal.uanNumber || '—'}`,
    ],
  ];

  leftPairs.forEach(([label, val], idx) => {
    const yPos = 118 + idx * 22;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(label, 48, yPos);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(val, 140, yPos);
  });

  rightPairs.forEach(([label, val], idx) => {
    const yPos = 118 + idx * 22;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(label, 312, yPos);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(val, 392, yPos);
  });

  // SALARY DETAILS box matching reference format
  const boxX = 36;
  const boxW = pageW - 72;
  const boxY = 200;

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.rect(boxX, boxY, boxW, 28, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('SALARY DETAILS', boxX + 12, boxY + 18);

  // Days strip
  const daysY = boxY + 28;
  doc.rect(boxX, daysY, boxW, 44, 'D');
  const dayCols = [
    ['Actual Payable Days', formatDaysClean(p.actualPayableDays, 1)],
    ['Total Working Days', formatDaysClean(p.totalWorkingDays, 1)],
    ['Loss Of Pay Days', formatDaysClean(p.lossOfPayDays, 2)],
    [
      'Days Payable',
      Number.isInteger(p.daysPayable)
        ? String(p.daysPayable)
        : formatDaysClean(p.daysPayable, 2),
    ],
  ];
  const dayColW = boxW / 4;
  dayCols.forEach(([lbl, val], idx) => {
    const x = boxX + 12 + idx * dayColW;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(lbl, x, daysY + 16);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(val, x, daysY + 32);
  });

  // Two columns inside SALARY DETAILS
  const gridY = daysY + 44;
  const halfW = boxW / 2;
  const leftAmtX = boxX + halfW - 84;
  const leftYtdX = boxX + halfW - 8;
  const rightAmtX = boxX + boxW - 84;
  const rightYtdX = boxX + boxW - 8;

  // Header row for left & right
  doc.setFillColor(248, 250, 252);
  doc.rect(boxX, gridY, halfW, 24, 'FD');
  doc.rect(boxX + halfW, gridY, halfW, 24, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('EARNINGS', boxX + 10, gridY + 15);
  doc.text('Amount', leftAmtX, gridY + 15, { align: 'right' });
  doc.text('YTD', leftYtdX, gridY + 15, { align: 'right' });

  doc.text('CONTRIBUTIONS', boxX + halfW + 10, gridY + 15);
  doc.text('Amount', rightAmtX, gridY + 15, { align: 'right' });
  doc.text('YTD', rightYtdX, gridY + 15, { align: 'right' });

  const earningsRows: Array<[string, number, number]> = [
    ['Basic', p.basic, ytd.basic],
    ['HRA', p.hra, ytd.hra],
    ['Medical Allowance', p.medicalAllowance, ytd.medicalAllowance],
    ['Conveyance Allowance', p.conveyance, ytd.conveyance],
    ['Special Allowance', p.specialAllowance, ytd.specialAllowance],
    ['Over Time (OT)', p.overtimeAllowance, ytd.overtimeAllowance],
    ...(p.internetAllowance > 0 || ytd.internetAllowance > 0
      ? ([['Internet Allowance', p.internetAllowance, ytd.internetAllowance]] as Array<
          [string, number, number]
        >)
      : []),
  ];

  // Draw Left Column rows
  let leftY = gridY + 42;
  doc.setFontSize(8);
  earningsRows.forEach(([label, amt, ytdAmt]) => {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(label, boxX + 10, leftY, { maxWidth: halfW - 155 });
    doc.setTextColor(15, 23, 42);
    doc.text(formatAmountIN(amt), leftAmtX, leftY, { align: 'right' });
    doc.setTextColor(71, 85, 105);
    doc.text(formatAmountIN(ytdAmt), leftYtdX, leftY, { align: 'right' });
    leftY += 22;
  });

  // Draw Right Column: Contributions + Taxes & Deductions
  let rightY = gridY + 42;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text('PF Employee', boxX + halfW + 10, rightY);
  doc.setTextColor(15, 23, 42);
  doc.text(formatAmountIN(p.pfEmployee), rightAmtX, rightY, { align: 'right' });
  doc.setTextColor(71, 85, 105);
  doc.text(formatAmountIN(ytd.pfEmployee), rightYtdX, rightY, { align: 'right' });
  rightY += 20;

  doc.setDrawColor(226, 232, 240);
  doc.line(boxX + halfW + 10, rightY - 10, boxX + boxW - 10, rightY - 10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Total Contributions (B)', boxX + halfW + 10, rightY + 4);
  doc.text(formatAmountIN(p.totalContributionsB), rightAmtX, rightY + 4, {
    align: 'right',
  });
  doc.text(formatAmountIN(ytd.totalContributionsB), rightYtdX, rightY + 4, {
    align: 'right',
  });
  rightY += 26;

  // TAXES & DEDUCTIONS header
  doc.setFillColor(248, 250, 252);
  doc.rect(boxX + halfW, rightY - 12, halfW, 22, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.text('TAXES & DEDUCTIONS', boxX + halfW + 10, rightY + 3);
  doc.text('Amount', rightAmtX, rightY + 3, { align: 'right' });
  doc.text('YTD', rightYtdX, rightY + 3, { align: 'right' });
  rightY += 26;

  const taxDedRows: Array<[string, number, number]> = [
    ['Income Tax (TDS)', p.tds, ytd.tds],
    ['Professional Tax', p.professionalTax, ytd.professionalTax],
    [
      'Medical Insurance',
      p.medicalInsurance,
      ytd.medicalInsurance,
    ],
    [
      p.otherDeductionNote
        ? `Other (${p.otherDeductionNote.slice(0, 14)})`
        : 'Other deductions',
      p.otherDeductions,
      ytd.otherDeductions,
    ],
  ];

  taxDedRows.forEach(([label, amt, ytdAmt]) => {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(label, boxX + halfW + 10, rightY, { maxWidth: halfW - 155 });
    doc.setTextColor(15, 23, 42);
    doc.text(formatAmountIN(amt), rightAmtX, rightY, { align: 'right' });
    doc.setTextColor(71, 85, 105);
    doc.text(formatAmountIN(ytdAmt), rightYtdX, rightY, { align: 'right' });
    rightY += 20;
  });

  const totalsY = Math.max(leftY, rightY) + 8;
  doc.setDrawColor(203, 213, 225);
  doc.rect(boxX, gridY + 24, halfW, totalsY - (gridY + 24) + 14, 'D');
  doc.rect(boxX + halfW, gridY + 24, halfW, totalsY - (gridY + 24) + 14, 'D');

  doc.line(boxX + 10, totalsY - 12, boxX + halfW - 10, totalsY - 12);
  doc.line(boxX + halfW + 10, totalsY - 12, boxX + boxW - 10, totalsY - 12);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text('Total Earnings (A)', boxX + 10, totalsY + 4, {
    maxWidth: halfW - 152,
  });
  doc.text(formatAmountIN(p.totalEarningsA), leftAmtX, totalsY + 4, {
    align: 'right',
  });
  doc.text(formatAmountIN(ytd.totalEarningsA), leftYtdX, totalsY + 4, {
    align: 'right',
  });

  doc.text('Total Taxes & Ded. (C)', boxX + halfW + 10, totalsY + 4, {
    maxWidth: halfW - 152,
  });
  doc.text(formatAmountIN(p.totalTaxesAndDeductionsC), rightAmtX, totalsY + 4, {
    align: 'right',
  });
  doc.text(formatAmountIN(ytd.totalTaxesAndDeductionsC), rightYtdX, totalsY + 4, {
    align: 'right',
  });

  // Net Salary Payable Box
  const netY = totalsY + 26;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(boxX, netY, boxW, 56, 4, 4, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Net Salary Payable ( A - B - C )', boxX + 14, netY + 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(formatAmountIN(p.netSalaryPayable), boxX + boxW - 14, netY + 20, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Net Salary in words', boxX + 14, netY + 41);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(p.netSalaryInWords, boxX + boxW - 14, netY + 41, {
    align: 'right',
  });

  // Footer note
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `**Note : All amounts displayed in this payslip are in ${statement.currency}`,
    boxX,
    netY + 76
  );

  doc.save(`MyHR_Payslip_${employee.employeeCode}_${monthStr}.pdf`);
}

export function downloadTaxComputationPdf(
  employee: PrivateEmployee,
  _settings: OfficeSettings,
  statement: PayrollAndTaxStatement
): void {
  const tc = statement.taxComputation;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 24;
  const w = pageW - margin * 2;
  let y = 26;

  const drawCell = (
    x: number,
    cy: number,
    cw: number,
    ch: number,
    text: string,
    opts?: {
      bold?: boolean;
      align?: 'left' | 'right' | 'center';
      fill?: [number, number, number];
      fontSize?: number;
    }
  ) => {
    if (opts?.fill) {
      doc.setFillColor(...opts.fill);
      doc.rect(x, cy, cw, ch, 'FD');
    } else {
      doc.rect(x, cy, cw, ch, 'D');
    }
    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(opts?.fontSize ?? 7.2);
    doc.setTextColor(15, 23, 42);
    const pad = 4;
    const textY = cy + ch / 2 + 2.5;
    if (opts?.align === 'right') {
      doc.text(text, x + cw - pad, textY, { align: 'right' });
    } else if (opts?.align === 'center') {
      doc.text(text, x + cw / 2, textY, { align: 'center' });
    } else {
      doc.text(text, x + pad, textY);
    }
  };

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.5);

  // Title
  drawCell(margin, y, w, 18, 'Income Tax Computation', {
    bold: true,
    align: 'center',
    fill: [248, 250, 252],
    fontSize: 9.5,
  });
  y += 18;

  // Name & PAN
  doc.rect(margin, y, w, 26, 'D');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('Employee Name', margin + 5, y + 10);
  doc.text('PAN No. of Employee', margin + w - 5, y + 10, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(employee.fullName.toUpperCase(), margin + 5, y + 21);
  doc.text(
    employee.panNumber || employee.salary?.panMasked || '—',
    margin + w - 5,
    y + 21,
    { align: 'right' }
  );
  y += 26;

  // FY header
  drawCell(
    margin,
    y,
    w,
    16,
    `Details of salary and tax deduction (${tc.fyLabel}) · ${
      tc.regime === 'NEW' ? 'New Tax Regime' : 'Old Tax Regime'
    }`,
    { bold: true, align: 'center', fill: [248, 250, 252], fontSize: 8 }
  );
  y += 16;

  const col1 = 24;
  const col3 = 68;
  const col4 = 72;
  const col5 = 72;
  const col2 = w - col1 - col3 - col4 - col5;

  const addRow = (
    c1: string,
    c2: string,
    c3: string,
    c4: string,
    c5: string,
    bold = false,
    fill?: [number, number, number]
  ) => {
    const h = 13;
    drawCell(margin, y, col1, h, c1, { bold, align: 'center', fill });
    drawCell(margin + col1, y, col2, h, c2.slice(0, 76), { bold, fill });
    drawCell(margin + col1 + col2, y, col3, h, c3, {
      bold,
      align: 'right',
      fill,
    });
    drawCell(margin + col1 + col2 + col3, y, col4, h, c4, {
      bold,
      align: 'right',
      fill,
    });
    drawCell(margin + col1 + col2 + col3 + col4, y, col5, h, c5, {
      bold,
      align: 'right',
      fill,
    });
    y += h;
  };

  addRow('1.', 'Gross Salary', '', '', '', true, [248, 250, 252]);
  addRow('(a)', 'Salary as per provisions contained in section 17(1)', '', formatAmountIN(tc.sec17_1_salary), '');
  addRow('(b)', 'Value of perquisites under section 17(2)', '', formatAmountIN(tc.sec17_2_perquisites), '');
  addRow('(c)', 'Profits in lieu of salary under section 17(3)', '', formatAmountIN(tc.sec17_3_profitsInLieu), '');
  addRow('(d)', 'Total', '', '', formatAmountIN(tc.grossSalaryCurrent1_d), true);
  addRow('(e)', 'Reported total amount of salary received from other employer(s)', '', '', formatAmountIN(tc.otherEmployerSalary1_e));

  addRow('2.', 'Less : Allowances to the extent exempt under section 10', '', '', '', true, [248, 250, 252]);
  addRow('(a)', 'Travel concession or assistance under section 10(5)', '', formatAmountIN(tc.sec10_5_lta), '');
  addRow('(b)', 'Death-cum-retirement gratuity under section 10(10)', '', formatAmountIN(tc.sec10_10_gratuity), '');
  addRow('(c)', 'Commuted value of pension under section 10(10A)', '', formatAmountIN(tc.sec10_10A_pension), '');
  addRow('(d)', 'Cash equivalent of leave salary encashment under section 10(10AA)', '', formatAmountIN(tc.sec10_10AA_leaveEncashment), '');
  addRow('(e)', 'House rent allowance under section 10(13A)', '', formatAmountIN(tc.sec10_13A_hra), '');
  addRow('(f)', 'Amount of any other exemption under section 10', '', '', '');
  addRow('(g)', 'Total amount of any other exemption under section 10', '', formatAmountIN(tc.sec10_otherTotal), '');
  addRow('(h)', 'Total amount of exemption claimed under section 10', '', '', formatAmountIN(tc.sec10_totalExemption2_h));

  addRow('3.', 'Total amount of salary received from current employer [1(d)-2(h)]', '', '', formatAmountIN(tc.totalSalaryFromCurrentEmployer3), true);
  addRow('4.', 'Less: Deductions under section 19', '', '', '', true, [248, 250, 252]);
  addRow('(a)', 'Standard deduction under section 19', '', formatAmountIN(tc.sec19_standardDeduction4_a), '');
  addRow('(b)', 'Entertainment allowance under section 19', '', formatAmountIN(tc.sec19_entertainmentAllowance4_b), '');
  addRow('(c)', 'Tax on employment under section 19', '', formatAmountIN(tc.sec19_taxOnEmployment4_c), '');
  addRow('5.', 'Total amount of deductions under section 19 [4(a)+4(b)+4(c)]', '', '', formatAmountIN(tc.totalDeductionsSec19_5), true);
  addRow('6.', 'Income chargeable under the head "Salaries" [(3+1(e)-5]', '', '', formatAmountIN(tc.incomeChargeableUnderSalaries6), true);

  addRow('7.', 'Add: Any other income reported by employee u/s 392(2B)', '', '', '', true, [248, 250, 252]);
  addRow('(a)', 'Income (or admissible loss) from house property offered for TDS', '', formatAmountIN(tc.otherIncomeHouseProperty7_a), '');
  addRow('(b)', 'Income under the head Other Sources offered for TDS', '', formatAmountIN(tc.otherIncomeOtherSources7_b), '');
  addRow('8.', 'Total amount of other income reported [7(a)+7(b)]', '', '', formatAmountIN(tc.totalOtherIncome8));
  addRow('9.', 'Gross total income (6+8)', '', '', formatAmountIN(tc.grossTotalIncome9), true, [248, 250, 252]);

  addRow('10.', 'Deductions under Chapter VI-A', '', 'Gross Amount', 'Deductible Amt', true, [248, 250, 252]);
  addRow('(a)', 'LIC premia, PF, PPF etc. under section 123', '', formatAmountIN(tc.chap6A.s123_licPfPpf.gross), formatAmountIN(tc.chap6A.s123_licPfPpf.deductible));
  addRow('(b)', 'Contribution to certain pension funds under section 123', '', formatAmountIN(tc.chap6A.s123_pensionFund.gross), formatAmountIN(tc.chap6A.s123_pensionFund.deductible));
  addRow('(c)', 'Contribution by taxpayer to pension scheme under section 124', '', formatAmountIN(tc.chap6A.s124_npsTaxpayer.gross), formatAmountIN(tc.chap6A.s124_npsTaxpayer.deductible));
  addRow('(d)', 'Total deduction under section 123 and 124', '', formatAmountIN(tc.chap6A.s123_124_total.gross), formatAmountIN(tc.chap6A.s123_124_total.deductible));
  addRow('(e)', 'Amount deposited to notified pension scheme u/s 124', '', formatAmountIN(tc.chap6A.s124_npsNotified1B.gross), formatAmountIN(tc.chap6A.s124_npsNotified1B.deductible));
  addRow('(f)', 'Contribution by Employer to pension scheme u/s 124', '', formatAmountIN(tc.chap6A.s124_npsEmployer.gross), formatAmountIN(tc.chap6A.s124_npsEmployer.deductible));
  addRow('(g)', 'Health insurance premia under section 126', '', formatAmountIN(tc.chap6A.s126_healthInsurance.gross), formatAmountIN(tc.chap6A.s126_healthInsurance.deductible));
  addRow('(h)', 'Interest on higher education loan under section 129', '', formatAmountIN(tc.chap6A.s129_higherEduLoan.gross), formatAmountIN(tc.chap6A.s129_higherEduLoan.deductible));
  addRow('(i)', 'Donations under section 133 (Gross / Qualifying / Deductible)', formatAmountIN(tc.chap6A.s133_donations.gross), formatAmountIN(tc.chap6A.s133_donations.qualifying), formatAmountIN(tc.chap6A.s133_donations.deductible));
  addRow('(j)', 'Interest on deposits in savings account under section 153', '', formatAmountIN(tc.chap6A.s153_savingsInterest.gross), formatAmountIN(tc.chap6A.s153_savingsInterest.deductible));
  addRow('(k)', 'Amount deductible under any other provision of Chapter VI-A', formatAmountIN(tc.chap6A.otherProvision.gross), '', formatAmountIN(tc.chap6A.otherProvision.deductible));
  addRow('(l)', 'Total under any other provision(s) of Chapter VI-A', formatAmountIN(tc.chap6A.otherTotal.gross), formatAmountIN(tc.chap6A.otherTotal.qualifying), formatAmountIN(tc.chap6A.otherTotal.deductible));

  addRow('11.', 'Aggregate of deductible amount under Chapter VI-A', '', '', formatAmountIN(tc.aggregateChap6A_11), true);
  addRow('12.', 'Total taxable income (9-11)', '', '', formatAmountIN(tc.totalTaxableIncome12), true, [248, 250, 252]);
  addRow('13.', 'Tax on total income', '', '', formatAmountIN(tc.taxOnTotalIncome13));
  addRow('14.', 'Rebate under section 87A, if applicable', '', '', formatAmountIN(tc.rebateSec87A_14));
  addRow('15.', 'Surcharge, wherever applicable', '', '', formatAmountIN(tc.surcharge15));
  addRow('16.', 'Health and education cess', '', '', formatAmountIN(tc.healthAndEducationCess16));
  addRow('17.', 'Tax payable (13+15+16-14)', '', '', formatAmountIN(tc.taxPayable17), true);
  addRow('18.', 'Less: Relief under section 89 (attach details)', '', '', formatAmountIN(tc.reliefSec89_18));
  addRow('19.', 'Net tax payable (17-18)', '', '', formatAmountIN(tc.netTaxPayable19), true, [248, 250, 252]);
  addRow('20.', 'Tax Paid Till Now', '', '', formatAmountIN(tc.taxPaidTillNow20));
  addRow('21.', 'Remaining Tax To Be Paid', '', '', formatAmountIN(tc.remainingTaxToBePaid21), true);

  // Tax Deductions Details
  drawCell(margin, y, w, 14, 'Tax Deductions Details', {
    bold: true,
    align: 'center',
    fill: [248, 250, 252],
    fontSize: 7.5,
  });
  y += 14;

  const mColW = w / 13;
  drawCell(margin, y, mColW, 13, 'Month', {
    bold: true,
    align: 'center',
    fill: [248, 250, 252],
    fontSize: 6.2,
  });
  tc.monthlyTaxSchedule.forEach((m, i) => {
    drawCell(margin + mColW * (i + 1), y, mColW, 13, m.label, {
      bold: true,
      align: 'center',
      fill: [248, 250, 252],
      fontSize: 6.2,
    });
  });
  y += 13;

  drawCell(margin, y, mColW, 13, 'Total Tax', {
    bold: true,
    align: 'center',
    fontSize: 6.2,
  });
  tc.monthlyTaxSchedule.forEach((m, i) => {
    drawCell(margin + mColW * (i + 1), y, mColW, 13, formatAmountIN(m.tdsAmount), {
      align: 'center',
      fontSize: 6.2,
    });
  });
  y += 22;

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    '* This is computer generated statement, does not require signature.',
    margin,
    y
  );

  doc.save(
    `MyHR_Income_Tax_Computation_${employee.employeeCode}_${tc.fyStartYear}_${tc.fyEndYear}.pdf`
  );
}
