import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Check,
  Download,
  FileSpreadsheet,
  Laptop,
  X,
} from 'lucide-react';
import type {
  AttendanceRecord,
  Holiday,
  LeaveBalance,
  LeaveRequest,
  LeaveType,
  OfficeSettings,
  PrivateEmployee,
  PublicEmployee,
  WfhRequest,
} from '../types';
import { apiFetch, downloadAuthorizedFile } from '../lib/api';

interface AttendanceAndRequestsProps {
  token: string;
  user: PrivateEmployee;
  settings: OfficeSettings;
  employees: PublicEmployee[];
  holidays: Holiday[];
  leaveBalance: LeaveBalance;
  initialSubTab?: string;
  onRefreshParent: () => void;
}

const STATUS_STYLE: Record<
  AttendanceRecord['status'],
  { label: string; badge: string }
> = {
  PRESENT: {
    label: 'Present',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  LATE: {
    label: 'Late Login',
    badge: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  ABSENT: {
    label: 'Absent',
    badge: 'bg-red-100 text-red-900 border-red-300',
  },
  WFH: {
    label: 'WFH',
    badge: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  LEAVE: {
    label: 'On Leave',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  HOLIDAY: {
    label: 'Holiday',
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  WEEKEND: {
    label: 'Weekend',
    badge: 'bg-slate-50 text-slate-400 border-slate-200',
  },
};

export const AttendanceAndRequests: React.FC<AttendanceAndRequestsProps> = ({
  token,
  user,
  settings,
  employees,
  holidays,
  leaveBalance,
  initialSubTab,
  onRefreshParent,
}) => {
  const canReview = user.role === 'ADMIN' || user.role === 'HR';
  const [subTab, setSubTab] = useState<'calendar' | 'leaves' | 'wfh' | 'approvals'>(
    (initialSubTab as 'calendar' | 'leaves' | 'wfh' | 'approvals') || 'calendar'
  );

  useEffect(() => {
    if (
      initialSubTab === 'calendar' ||
      initialSubTab === 'leaves' ||
      initialSubTab === 'wfh' ||
      initialSubTab === 'approvals'
    ) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [selectedMonth, setSelectedMonth] = useState(defaultMonth);
  const [selectedEmpId, setSelectedEmpId] = useState(user.id);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [wfhList, setWfhList] = useState<WfhRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Leave Form
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const [leaveType, setLeaveType] = useState<LeaveType>('CASUAL');
  const [leaveStart, setLeaveStart] = useState(todayIso);
  const [leaveEnd, setLeaveEnd] = useState(todayIso);
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [leaveReason, setLeaveReason] = useState('');

  // WFH Form
  const [wfhStart, setWfhStart] = useState(todayIso);
  const [wfhEnd, setWfhEnd] = useState(todayIso);
  const [wfhReason, setWfhReason] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [attRes, lvRes, wfhRes] = await Promise.all([
        apiFetch<{ records: AttendanceRecord[] }>(
          `/api/attendance?month=${selectedMonth}&employeeId=${selectedEmpId}`,
          token
        ),
        apiFetch<{ leaves: LeaveRequest[] }>('/api/leaves', token),
        apiFetch<{ wfhRequests: WfhRequest[] }>('/api/wfh', token),
      ]);
      setRecords(attRes.records);
      setLeaves(lvRes.leaves);
      setWfhList(wfhRes.wfhRequests);
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load data.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedMonth, selectedEmpId, token]);

  const handleExportExcel = async () => {
    setExporting(true);
    setMsg(null);
    try {
      await downloadAuthorizedFile(
        `/api/attendance/export?month=${selectedMonth}`,
        token,
        `MyHR_Attendance_${selectedMonth}.xlsx`
      );
      setMsg({
        type: 'ok',
        text: `Downloaded MyHR_Attendance_${selectedMonth}.xlsx (Red = Absent, Yellow = Late Login).`,
      });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Excel export failed.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/api/leaves', token, {
        method: 'POST',
        body: JSON.stringify({
          leaveType,
          startDate: leaveStart,
          endDate: leaveEnd,
          isHalfDay,
          reason: leaveReason,
        }),
      });
      setLeaveReason('');
      setMsg({ type: 'ok', text: 'Leave request submitted for review.' });
      await loadData();
      onRefreshParent();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not apply leave.',
      });
    }
  };

  const handleSubmitWfh = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/api/wfh', token, {
        method: 'POST',
        body: JSON.stringify({
          startDate: wfhStart,
          endDate: wfhEnd,
          reason: wfhReason,
        }),
      });
      setWfhReason('');
      setMsg({ type: 'ok', text: 'WFH request submitted for approval.' });
      await loadData();
      onRefreshParent();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not submit WFH request.',
      });
    }
  };

  const handleReviewLeave = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    setMsg(null);
    try {
      await apiFetch(`/api/leaves/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setMsg({ type: 'ok', text: `Leave request ${status.toLowerCase()}.` });
      await loadData();
      onRefreshParent();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Action failed.',
      });
    }
  };

  const handleReviewWfh = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    setMsg(null);
    try {
      await apiFetch(`/api/wfh/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setMsg({ type: 'ok', text: `WFH request ${status.toLowerCase()}.` });
      await loadData();
      onRefreshParent();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Action failed.',
      });
    }
  };

  // Build calendar cells for selectedMonth
  const [yNum, mNum] = selectedMonth.split('-').map(Number);
  const daysInMonth = new Date(yNum, mNum, 0).getDate();
  const firstDow = new Date(yNum, mNum - 1, 1).getDay();
  const recordMap = new Map(records.map((r) => [r.date, r]));
  const holidayMap = new Map(holidays.map((h) => [h.date, h]));

  const summary = {
    present: records.filter((r) => r.status === 'PRESENT').length,
    late: records.filter((r) => r.status === 'LATE').length,
    absent: records.filter((r) => r.status === 'ABSENT').length,
    wfh: records.filter((r) => r.status === 'WFH').length,
    leave: records.filter((r) => r.status === 'LEAVE').length,
  };

  const myLeaves = leaves.filter((l) => l.employeeId === user.id);
  const myWfh = wfhList.filter((w) => w.employeeId === user.id);
  const pendingLeaves = leaves.filter((l) => l.status === 'PENDING');
  const pendingWfh = wfhList.filter((w) => w.status === 'PENDING');

  return (
    <div className="space-y-6 min-w-0">
      {/* Header & Segmented Sub-navigation */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Attendance, Leaves & WFH
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {settings.radiusMeters}m office premises rule · Late cutoff{' '}
            {settings.lateCutoffTime} · Monthly Excel registers
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
          {[
            { id: 'calendar', label: 'Attendance Log' },
            { id: 'leaves', label: 'Leaves' },
            { id: 'wfh', label: 'WFH Requests' },
            ...(canReview
              ? [
                  {
                    id: 'approvals',
                    label: `Approvals (${pendingLeaves.length + pendingWfh.length})`,
                  },
                ]
              : []),
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {msg && (
        <div
          className={`p-3.5 rounded-lg border text-xs font-medium ${
            msg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* TAB 1: Monthly Attendance Calendar & Excel Export */}
      {subTab === 'calendar' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 min-w-0">
              <div className="min-w-0">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Month
                </label>
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-full sm:w-auto px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                />
              </div>

              {canReview && (
                <div className="min-w-0">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Employee
                  </label>
                  <select
                    value={selectedEmpId}
                    onChange={(e) => setSelectedEmpId(e.target.value)}
                    className="w-full sm:w-auto max-w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.employeeCode} · {emp.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 sm:gap-4 min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
                <span className="text-emerald-700 font-semibold">
                  Present: {summary.present}
                </span>
                <span className="text-amber-700 font-semibold">
                  Late: {summary.late}
                </span>
                <span className="text-red-700 font-semibold">
                  Absent: {summary.absent}
                </span>
                <span className="text-blue-700 font-semibold">
                  WFH: {summary.wfh}
                </span>
                <span className="text-slate-600 font-semibold">
                  Leave: {summary.leave}
                </span>
              </div>

              {canReview && (
                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={exporting}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                  {exporting ? 'Generating...' : 'Download Excel (.xlsx)'}
                </button>
              )}
            </div>
          </div>

          {canReview && (
            <div className="px-4 py-2.5 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>
                HR Excel Export includes all active employees for{' '}
                <span className="font-mono font-semibold text-slate-800">
                  {selectedMonth}
                </span>
                .
              </span>
              <span className="font-medium text-slate-800">
                Color coding: Red cell = Absent · Yellow cell = Late Login
              </span>
            </div>
          )}

          {/* Calendar Grid */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 sm:p-6 min-w-0">
            <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-[11px] sm:text-xs font-semibold text-slate-500 pb-2 sm:pb-3 border-b border-slate-100">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="min-w-0">
                  <span className="sm:hidden">{d[0]}</span>
                  <span className="hidden sm:inline">{d}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1 sm:gap-2 mt-2 sm:mt-3">
              {Array.from({ length: firstDow }).map((_, idx) => (
                <div key={`empty-${idx}`} className="h-12 sm:h-20 rounded-md sm:rounded-lg bg-slate-50/50 min-w-0" />
              ))}
              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const day = idx + 1;
                const dateStr = `${selectedMonth}-${String(day).padStart(2, '0')}`;
                const dow = new Date(yNum, mNum - 1, day).getDay();
                const rec = recordMap.get(dateStr);
                const hol = holidayMap.get(dateStr);

                let statusKey: AttendanceRecord['status'] | null = rec
                  ? rec.status
                  : hol
                  ? 'HOLIDAY'
                  : dow === 0 || dow === 6
                  ? 'WEEKEND'
                  : dateStr < todayIso
                  ? 'ABSENT'
                  : null;

                const style = statusKey ? STATUS_STYLE[statusKey] : null;
                const mobileShortLabel = hol
                  ? 'Hol'
                  : statusKey === 'PRESENT'
                  ? 'P'
                  : statusKey === 'LATE'
                  ? 'L'
                  : statusKey === 'ABSENT'
                  ? 'A'
                  : statusKey === 'WFH'
                  ? 'WFH'
                  : statusKey === 'LEAVE'
                  ? 'Lv'
                  : statusKey === 'HOLIDAY'
                  ? 'Hol'
                  : statusKey === 'WEEKEND'
                  ? 'Wk'
                  : '';

                return (
                  <div
                    key={dateStr}
                    className={`h-12 sm:h-20 p-1 sm:p-2 rounded-md sm:rounded-lg border flex flex-col justify-between text-left min-w-0 overflow-hidden ${
                      statusKey === 'ABSENT'
                        ? 'bg-red-50/70 border-red-200'
                        : statusKey === 'LATE'
                        ? 'bg-amber-50/80 border-amber-200'
                        : statusKey === 'PRESENT'
                        ? 'bg-emerald-50/40 border-emerald-200'
                        : statusKey === 'WFH'
                        ? 'bg-blue-50/50 border-blue-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-0.5 min-w-0">
                      <span className="font-mono text-[11px] sm:text-xs font-semibold text-slate-800 tabular-nums">
                        {String(day).padStart(2, '0')}
                      </span>
                      {rec?.checkInTime && (
                        <span className="hidden sm:inline font-mono text-[10px] text-slate-500 tabular-nums">
                          {rec.checkInTime}
                        </span>
                      )}
                    </div>
                    {style && (
                      <span
                        className={`text-[9px] sm:text-[10px] font-semibold px-1 sm:px-1.5 py-0.5 rounded border w-full sm:w-fit truncate text-center sm:text-left ${style.badge}`}
                      >
                        <span className="sm:hidden">{mobileShortLabel}</span>
                        <span className="hidden sm:inline">{hol ? hol.name : style.label}</span>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tabular Punch Logs */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden min-w-0">
            <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Daily Punch Details ({loading ? 'Loading...' : `${records.length} logs`})
              </h2>
            </div>

            {/* Mobile Card List (No Horizontal Scroll) */}
            <div className="sm:hidden divide-y divide-slate-100">
              {records.length === 0 ? (
                <p className="py-8 px-4 text-center text-xs text-slate-500">
                  No attendance logs recorded for this month yet.
                </p>
              ) : (
                [...records]
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((r) => {
                    const st = STATUS_STYLE[r.status];
                    return (
                      <div key={r.id} className="p-4 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {r.date}
                          </span>
                          <span
                            className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${st.badge}`}
                          >
                            {st.label}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-[11px] bg-slate-50 rounded-lg p-2.5 border border-slate-200/70">
                          <div>
                            <p className="text-slate-400">In</p>
                            <p className="font-mono font-semibold text-slate-800 tabular-nums">
                              {r.checkInTime || '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-400">Out</p>
                            <p className="font-mono font-semibold text-slate-800 tabular-nums">
                              {r.checkOutTime || '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-slate-400">Hours</p>
                            <p className="font-mono font-semibold text-slate-800 tabular-nums">
                              {r.workHours ? `${r.workHours}h` : '—'}
                            </p>
                          </div>
                        </div>
                        {r.notes && (
                          <p className="text-[11px] text-slate-600 break-words">
                            {r.notes}
                          </p>
                        )}
                      </div>
                    );
                  })
              )}
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-semibold">Date</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Check-In</th>
                    <th className="py-3 px-4 font-semibold">Check-Out</th>
                    <th className="py-3 px-4 font-semibold text-right">Hours</th>
                    <th className="py-3 px-4 font-semibold">Verification / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {records.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No attendance logs recorded for this month yet.
                      </td>
                    </tr>
                  ) : (
                    [...records]
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .map((r) => {
                        const st = STATUS_STYLE[r.status];
                        return (
                          <tr key={r.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 font-mono text-slate-800 tabular-nums">
                              {r.date}
                            </td>
                            <td className="py-2.5 px-4">
                              <span
                                className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${st.badge}`}
                              >
                                {st.label}
                              </span>
                            </td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700">
                              {r.checkInTime || '—'}
                            </td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700">
                              {r.checkOutTime || '—'}
                            </td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-800">
                              {r.workHours ? `${r.workHours}h` : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600">{r.notes}</td>
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Leaves */}
      {subTab === 'leaves' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 min-w-0">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-teal-600" />
                Apply for Leave
              </h2>
              {leaveBalance.appliedLevel && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 border border-teal-200">
                  {leaveBalance.appliedLevel}
                </span>
              )}
            </div>
            <form onSubmit={handleSubmitLeave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Leave Type
                </label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="CASUAL">
                    Casual Leave ({leaveBalance.casualTotal - leaveBalance.casualUsed} left)
                  </option>
                  <option value="SICK">
                    Sick Leave ({leaveBalance.sickTotal - leaveBalance.sickUsed} left)
                  </option>
                  <option value="EARNED">
                    Earned Leave ({leaveBalance.earnedTotal - leaveBalance.earnedUsed} left)
                  </option>
                  <option value="UNPAID">Loss of Pay (Unpaid)</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    From
                  </label>
                  <input
                    type="date"
                    value={leaveStart}
                    onChange={(e) => setLeaveStart(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    To
                  </label>
                  <input
                    type="date"
                    value={leaveEnd}
                    onChange={(e) => setLeaveEnd(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isHalfDay}
                  onChange={(e) => setIsHalfDay(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                Request half-day leave (when start and end dates match)
              </label>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Reason
                </label>
                <textarea
                  rows={3}
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Brief note for your manager and HR..."
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
              >
                Submit Leave Application
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 min-w-0">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
              My Leave History
            </h2>
            {myLeaves.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                You have not submitted any leave applications yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {myLeaves.map((lv) => (
                  <div
                    key={lv.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {lv.leaveType} Leave ·{' '}
                        <span className="font-mono text-xs text-slate-600 tabular-nums">
                          {lv.startDate} to {lv.endDate} ({lv.days}d)
                        </span>
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">{lv.reason}</p>
                      {lv.reviewedBy && (
                        <p className="text-[11px] text-slate-400 mt-1">
                          Reviewed by {lv.reviewedBy}
                        </p>
                      )}
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-md border text-xs font-semibold w-fit shrink-0 ${
                        lv.status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : lv.status === 'REJECTED'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {lv.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: WFH Requests */}
      {subTab === 'wfh' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 min-w-0">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2 mb-2">
              <Laptop className="w-4 h-4 text-blue-600" />
              Raise WFH Request
            </h2>
            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              Once approved, the {settings.radiusMeters}m office premises fence is
              automatically disabled on your approved dates.
            </p>
            <form onSubmit={handleSubmitWfh} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    From
                  </label>
                  <input
                    type="date"
                    value={wfhStart}
                    onChange={(e) => setWfhStart(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    To
                  </label>
                  <input
                    type="date"
                    value={wfhEnd}
                    onChange={(e) => setWfhEnd(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Work Plan / Reason
                </label>
                <textarea
                  rows={3}
                  value={wfhReason}
                  onChange={(e) => setWfhReason(e.target.value)}
                  placeholder="Describe why remote work is needed..."
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
              >
                Submit WFH Request
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 min-w-0">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
              My WFH Requests
            </h2>
            {myWfh.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                No WFH requests raised yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {myWfh.map((w) => (
                  <div
                    key={w.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                        {w.startDate} to {w.endDate}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">{w.reason}</p>
                      {w.reviewedBy && (
                        <p className="text-[11px] text-slate-400 mt-1">
                          Reviewed by {w.reviewedBy}
                        </p>
                      )}
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-md border text-xs font-semibold w-fit shrink-0 ${
                        w.status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : w.status === 'REJECTED'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {w.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: HR / Admin Approvals Queue */}
      {subTab === 'approvals' && canReview && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 min-w-0">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Pending Leave Requests ({pendingLeaves.length})
              </h2>
              <button
                type="button"
                onClick={handleExportExcel}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Excel Sheet
              </button>
            </div>
            {pendingLeaves.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                All leave applications have been reviewed.
              </p>
            ) : (
              <div className="space-y-3">
                {pendingLeaves.map((lv) => (
                  <div
                    key={lv.id}
                    className="p-4 rounded-lg border border-slate-200 bg-slate-50/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {lv.employeeName}{' '}
                          <span className="font-mono text-xs text-slate-500">
                            ({lv.employeeCode})
                          </span>
                        </p>
                        <p className="text-xs text-slate-500">
                          {lv.department} · {lv.leaveType} ·{' '}
                          <span className="font-mono tabular-nums">
                            {lv.startDate} → {lv.endDate} ({lv.days}d)
                          </span>
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-slate-700 mt-2">{lv.reason}</p>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleReviewLeave(lv.id, 'APPROVED')}
                        className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewLeave(lv.id, 'REJECTED')}
                        className="px-3 py-1.5 rounded-md border border-red-300 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 min-w-0">
            <h2 className="font-display text-base font-semibold text-slate-900 mb-4">
              Pending WFH Requests ({pendingWfh.length})
            </h2>
            {pendingWfh.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No pending WFH requests right now.
              </p>
            ) : (
              <div className="space-y-3">
                {pendingWfh.map((w) => (
                  <div
                    key={w.id}
                    className="p-4 rounded-lg border border-slate-200 bg-slate-50/50"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      {w.employeeName}{' '}
                      <span className="font-mono text-xs text-slate-500">
                        ({w.employeeCode})
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {w.department} · {w.startDate} → {w.endDate}
                    </p>
                    <p className="text-xs text-slate-700 mt-2">{w.reason}</p>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleReviewWfh(w.id, 'APPROVED')}
                        className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Approve WFH
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewWfh(w.id, 'REJECTED')}
                        className="px-3 py-1.5 rounded-md border border-red-300 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
