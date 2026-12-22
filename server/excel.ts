import type { DatabaseState } from './db.ts';

function sanitizeExcelCell(val: string | undefined | null): string {
  const str = (val ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

export async function generateMonthlyAttendanceWorkbook(
  db: DatabaseState,
  year: number,
  month: number // 1-12
): Promise<Buffer> {
  const ExcelJSImport = await import('exceljs');
  const ExcelJS = ExcelJSImport.default ?? ExcelJSImport;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'MyHR Portal';
  workbook.created = new Date();

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const monthLabel = `${monthNames[month - 1]} ${year}`;
  const daysInMonth = new Date(year, month, 0).getDate();

  const sheet = workbook.addWorksheet(`Attendance ${month}-${year}`, {
    views: [{ state: 'frozen', xSplit: 4, ySplit: 4 }],
  });

  // Title Row
  sheet.mergeCells(1, 1, 1, 4 + daysInMonth + 5);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = sanitizeExcelCell(
    `${db.settings.companyName} — Monthly Attendance Register (${monthLabel})`
  );
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(1).height = 28;

  // Legend Row (Row 2)
  sheet.getCell(2, 1).value = 'Legend:';
  sheet.getCell(2, 1).font = { bold: true, size: 10 };

  const legendItems = [
    { col: 2, text: 'P = Present', bg: 'FFD1FAE5', fg: 'FF065F46' },
    { col: 3, text: 'L = Late Login (Yellow)', bg: 'FFFEF08A', fg: 'FF854D0E' },
    { col: 4, text: 'A = Absent (Red)', bg: 'FFFECACA', fg: 'FF991B1B' },
    { col: 5, text: 'WFH = Work From Home', bg: 'FFDBEAFE', fg: 'FF1E40AF' },
    { col: 6, text: 'LV = Leave', bg: 'FFE2E8F0', fg: 'FF334155' },
  ];
  for (const item of legendItems) {
    const cell = sheet.getCell(2, item.col);
    cell.value = item.text;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: item.bg } };
    cell.font = { size: 9, bold: true, color: { argb: item.fg } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  }
  sheet.getRow(2).height = 20;

  // Header Row (Row 4)
  const headers: string[] = ['Employee ID', 'Full Name', 'Department', 'Designation'];
  for (let d = 1; d <= daysInMonth; d++) {
    headers.push(String(d).padStart(2, '0'));
  }
  headers.push('Present', 'Late', 'Absent', 'WFH', 'Leave');

  const headerRow = sheet.getRow(4);
  headerRow.values = headers;
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.font = { size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });

  const holidayMap = new Map<string, string>();
  for (const h of db.holidays) {
    holidayMap.set(h.date, h.name);
  }

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  db.employees.forEach((emp, empIndex) => {
    const rowNum = 5 + empIndex;
    const row = sheet.getRow(rowNum);
    row.height = 22;

    row.getCell(1).value = sanitizeExcelCell(emp.employeeCode);
    row.getCell(2).value = sanitizeExcelCell(emp.fullName);
    row.getCell(3).value = sanitizeExcelCell(emp.department);
    row.getCell(4).value = sanitizeExcelCell(emp.designation);

    for (let c = 1; c <= 4; c++) {
      row.getCell(c).font = { size: 10, bold: c <= 2, color: { argb: 'FF0F172A' } };
      row.getCell(c).alignment = { vertical: 'middle', horizontal: 'left' };
      row.getCell(c).border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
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
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = new Date(year, month - 1, d).getDay();

      const rec = db.attendance.find(
        (a) => a.employeeId === emp.id && a.date === dateStr
      );
      const approvedLeave = db.leaveRequests.find(
        (l) =>
          l.employeeId === emp.id &&
          l.status === 'APPROVED' &&
          l.startDate <= dateStr &&
          l.endDate >= dateStr
      );

      let code = '';
      let bg = 'FFFFFFFF';
      let fg = 'FF475569';
      let isBold = false;

      if (holidayMap.has(dateStr)) {
        code = 'H';
        bg = 'FFF1F5F9';
        fg = 'FF64748B';
      } else if (dow === 0 || dow === 6) {
        code = 'WO';
        bg = 'FFF8FAFC';
        fg = 'FF94A3B8';
      } else if (rec) {
        if (rec.status === 'ABSENT') {
          code = 'A';
          bg = 'FFFECACA'; // Red highlight for Absent
          fg = 'FF991B1B';
          isBold = true;
          countAbsent++;
        } else if (rec.status === 'LATE') {
          code = 'L';
          bg = 'FFFEF08A'; // Yellow highlight for Late Login
          fg = 'FF854D0E';
          isBold = true;
          countLate++;
        } else if (rec.status === 'WFH') {
          code = 'WFH';
          bg = 'FFDBEAFE';
          fg = 'FF1E40AF';
          isBold = true;
          countWfh++;
        } else if (rec.status === 'LEAVE') {
          code = 'LV';
          bg = 'FFE2E8F0';
          fg = 'FF334155';
          countLeave++;
        } else {
          code = 'P';
          bg = 'FFD1FAE5';
          fg = 'FF065F46';
          countPresent++;
        }
      } else if (approvedLeave) {
        code = 'LV';
        bg = 'FFE2E8F0';
        fg = 'FF334155';
        countLeave++;
      } else if (dateStr < todayStr) {
        // Past working day with no punch = Absent (Red)
        code = 'A';
        bg = 'FFFECACA';
        fg = 'FF991B1B';
        isBold = true;
        countAbsent++;
      } else {
        code = '-';
        bg = 'FFFFFFFF';
        fg = 'FFCBD5E1';
      }

      cell.value = code;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.font = { size: 9, bold: isBold, color: { argb: fg } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    }

    const totals = [countPresent, countLate, countAbsent, countWfh, countLeave];
    const totalColors = ['FF065F46', 'FF854D0E', 'FF991B1B', 'FF1E40AF', 'FF334155'];
    totals.forEach((val, idx) => {
      const cell = row.getCell(4 + daysInMonth + 1 + idx);
      cell.value = val;
      cell.font = { size: 10, bold: true, color: { argb: totalColors[idx] } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  // Column widths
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
