import { jsPDF } from 'jspdf';
import type { OfficeSettings, PrivateEmployee } from '../types';

export function downloadSalarySlipPdf(
  employee: PrivateEmployee,
  settings: OfficeSettings,
  monthStr: string
): void {
  if (!employee.salary) return;
  const sal = employee.salary;
  const gross =
    sal.basic +
    sal.hra +
    sal.conveyance +
    sal.specialAllowance +
    (sal.medicalAllowance ?? 0) +
    (sal.overtimeAllowance ?? 0) +
    (sal.internetAllowance ?? 0);
  const totalDeductions =
    sal.pfDeduction +
    sal.professionalTax +
    sal.tds +
    (sal.medicalInsuranceDeduction ?? 0) +
    (sal.otherDeduction ?? 0);
  const netPay = gross - totalDeductions;

  const [y, m] = monthStr.split('-').map(Number);
  const monthLabel = new Date(y, m - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 92, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(settings.companyName, 40, 40);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(settings.address, 40, 58);
  doc.text(`Salary Statement · ${monthLabel}`, 40, 74);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text('PAYSLIP', pageW - 40, 44, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text(`Emp ID: ${employee.employeeCode}`, pageW - 40, 60, { align: 'right' });

  // Employee details box
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(40, 114, pageW - 80, 108, 6, 6, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  const leftPairs = [
    ['Employee Name', employee.fullName],
    ['Employee ID', employee.employeeCode],
    ['Department', employee.department],
    ['Designation', employee.designation],
  ];
  const rightPairs = [
    ['Pay Period', monthLabel],
    [
      'Bank Account',
      sal.bankName
        ? `${sal.bankName}${sal.accountLast4 ? ` (•••• ${sal.accountLast4})` : ''}`
        : 'Pending Bank Update',
    ],
    [
      'PAN / UAN',
      `${employee.panNumber || sal.panMasked} / ${sal.uanNumber || '—'}`,
    ],
    [
      employee.aadhaarNumber ? 'Aadhaar' : 'Joining Date',
      employee.aadhaarNumber
        ? `XXXX-XXXX-${employee.aadhaarNumber.slice(-4)} (Joined ${employee.joiningDate})`
        : employee.joiningDate,
    ],
  ];

  leftPairs.forEach(([label, val], idx) => {
    const yPos = 136 + idx * 22;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(label, 56, yPos);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(val, 155, yPos);
  });

  rightPairs.forEach(([label, val], idx) => {
    const yPos = 136 + idx * 22;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(label, 315, yPos);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(val, 405, yPos);
  });

  const fmt = (n: number) =>
    `${sal.currency} ${n.toLocaleString('en-IN')}`;

  // Table Headers
  const tableTop = 248;
  const colW = (pageW - 96) / 2;
  const leftX = 40;
  const rightX = 40 + colW + 16;

  doc.setFillColor(241, 245, 249);
  doc.rect(leftX, tableTop, colW, 26, 'F');
  doc.rect(rightX, tableTop, colW, 26, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('EARNINGS', leftX + 12, tableTop + 17);
  doc.text('AMOUNT', leftX + colW - 12, tableTop + 17, { align: 'right' });
  doc.text('DEDUCTIONS', rightX + 12, tableTop + 17);
  doc.text('AMOUNT', rightX + colW - 12, tableTop + 17, { align: 'right' });

  const earnings: [string, number][] = [
    ['Basic Salary', sal.basic],
    ['House Rent Allowance (HRA)', sal.hra],
    ['Medical Allowance', sal.medicalAllowance ?? 0],
    ['Conveyance Allowance', sal.conveyance],
    ['Special Allowance', sal.specialAllowance],
    ['Overtime (OT) Allowance', sal.overtimeAllowance ?? 0],
    ['Internet Allowance', sal.internetAllowance ?? 0],
  ];

  const deductions: [string, number][] = [
    ['Provident Fund (PF)', sal.pfDeduction],
    ['Professional Tax', sal.professionalTax],
    ['Income Tax (TDS)', sal.tds],
    ['Medical Insurance', sal.medicalInsuranceDeduction ?? 0],
    [
      sal.otherDeductionNote
        ? `Other (${sal.otherDeductionNote.slice(0, 20)})`
        : 'Other Deductions',
      sal.otherDeduction ?? 0,
    ],
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  earnings.forEach(([label, amt], i) => {
    const yRow = tableTop + 48 + i * 24;
    doc.setTextColor(51, 65, 85);
    doc.text(label, leftX + 12, yRow);
    doc.setTextColor(15, 23, 42);
    doc.text(fmt(amt), leftX + colW - 12, yRow, { align: 'right' });
    doc.setDrawColor(241, 245, 249);
    doc.line(leftX, yRow + 8, leftX + colW, yRow + 8);
  });

  deductions.forEach(([label, amt], i) => {
    const yRow = tableTop + 48 + i * 24;
    doc.setTextColor(51, 65, 85);
    doc.text(label, rightX + 12, yRow);
    doc.setTextColor(15, 23, 42);
    doc.text(fmt(amt), rightX + colW - 12, yRow, { align: 'right' });
    doc.setDrawColor(241, 245, 249);
    doc.line(rightX, yRow + 8, rightX + colW, yRow + 8);
  });

  const maxRows = Math.max(earnings.length, deductions.length);
  const totalsY = tableTop + 48 + maxRows * 24 + 8;
  doc.setDrawColor(203, 213, 225);
  doc.line(leftX, totalsY - 12, leftX + colW, totalsY - 12);
  doc.line(rightX, totalsY - 12, rightX + colW, totalsY - 12);

  doc.setFont('helvetica', 'bold');
  doc.text('Gross Earnings', leftX + 12, totalsY + 4);
  doc.text(fmt(gross), leftX + colW - 12, totalsY + 4, { align: 'right' });

  doc.text('Total Deductions', rightX + 12, totalsY + 4);
  doc.text(fmt(totalDeductions), rightX + colW - 12, totalsY + 4, { align: 'right' });

  // Net Salary Summary Box
  const netY = totalsY + 38;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(40, netY, pageW - 80, 62, 6, 6, 'F');
  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('NET PAYABLE SALARY', 58, netY + 24);
  doc.text(
    `Credited to ${
      sal.bankName
        ? `${sal.bankName}${sal.accountLast4 ? ` (•••• ${sal.accountLast4})` : ''}`
        : 'Bank account pending'
    }${sal.ifscCode ? ` · IFSC ${sal.ifscCode}` : ''}`,
    58,
    netY + 42
  );

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(fmt(netPay), pageW - 58, netY + 37, { align: 'right' });

  // Footer note
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    'This is a computer-generated salary statement from MyHR Portal and does not require a physical signature.',
    40,
    netY + 95
  );

  doc.save(`MyHR_Payslip_${employee.employeeCode}_${monthStr}.pdf`);
}
