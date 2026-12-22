import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  FileSpreadsheet,
  Laptop,
  Megaphone,
  Receipt,
  Users,
  X,
} from 'lucide-react';
import type {
  Announcement,
  AttendanceRecord,
  Holiday,
  LeaveBalance,
  OfficeSettings,
  PrivateEmployee,
  PublicEmployee,
} from '../types';
import { GeofenceWidget } from './GeofenceWidget';
import { EmployeeAvatar } from './EmployeeAvatar';

export type NavSection =
  | 'home'
  | 'attendance'
  | 'directory'
  | 'payroll'
  | 'recruitment'
  | 'expense'
  | 'performance'
  | 'engagement'
  | 'asset'
  | 'helpdesk'
  | 'company'
  | 'admin';

interface DashboardHomeProps {
  token: string;
  user: PrivateEmployee;
  settings: OfficeSettings;
  leaveBalance: LeaveBalance;
  todayAttendance: AttendanceRecord | null;
  isWfhAllowedToday: boolean;
  teamSnapshot: PublicEmployee[];
  counts: {
    totalActive: number;
    inOffice: number;
    wfh: number;
    onLeave: number;
    notInYet: number;
    checkedOut: number;
  };
  pendingLeavesCount: number;
  pendingWfhCount: number;
  announcements: Announcement[];
  upcomingHolidays: Holiday[];
  onRefresh: () => void;
  onNavigate: (section: NavSection, subTab?: string) => void;
}

const PRESENCE_LABEL: Record<PublicEmployee['todayStatus'], { text: string; cls: string }> = {
  IN_OFFICE: { text: 'In Office', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  WFH: { text: 'WFH', cls: 'text-blue-700 bg-blue-50 border-blue-200' },
  ON_LEAVE: { text: 'On Leave', cls: 'text-slate-700 bg-slate-100 border-slate-200' },
  CHECKED_OUT: { text: 'Checked Out', cls: 'text-slate-600 bg-slate-50 border-slate-200' },
  NOT_IN_YET: { text: 'Not In Yet', cls: 'text-amber-700 bg-amber-50 border-amber-200' },
};

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  token,
  user,
  settings,
  leaveBalance,
  todayAttendance,
  isWfhAllowedToday,
  teamSnapshot,
  counts,
  pendingLeavesCount,
  pendingWfhCount,
  announcements,
  upcomingHolidays,
  onRefresh,
  onNavigate,
}) => {
  const [activeMobileKpi, setActiveMobileKpi] = useState<
    'team' | 'leave' | 'wfh' | 'requests' | null
  >(null);
  const [activeQuickAction, setActiveQuickAction] = useState<
    'leave' | 'wfh' | 'payroll' | null
  >(null);
  const quickActionsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const clearIfOutside = (event: PointerEvent) => {
      if (
        quickActionsRef.current &&
        !quickActionsRef.current.contains(event.target as Node)
      ) {
        setActiveQuickAction(null);
        const activeEl = document.activeElement;
        if (
          activeEl instanceof HTMLElement &&
          quickActionsRef.current.contains(activeEl)
        ) {
          activeEl.blur();
        }
      }
    };

    document.addEventListener('pointerdown', clearIfOutside);
    document.addEventListener('pointerup', clearIfOutside);
    return () => {
      document.removeEventListener('pointerdown', clearIfOutside);
      document.removeEventListener('pointerup', clearIfOutside);
    };
  }, []);

  const casualRemaining = Math.max(0, leaveBalance.casualTotal - leaveBalance.casualUsed);
  const sickRemaining = Math.max(0, leaveBalance.sickTotal - leaveBalance.sickUsed);
  const earnedRemaining = Math.max(0, leaveBalance.earnedTotal - leaveBalance.earnedUsed);

  const kpiCards: Array<{
    id: 'team' | 'leave' | 'wfh' | 'requests';
    title: string;
    Icon: React.ComponentType<{ className?: string }>;
    value: React.ReactNode;
    subtitle: string;
  }> = [
    {
      id: 'team',
      title: 'Team Present Today',
      Icon: Users,
      value: (
        <>
          {counts.inOffice + counts.wfh}{' '}
          <span className="text-sm font-normal text-slate-500">
            / {counts.totalActive} active
          </span>
        </>
      ),
      subtitle: `${counts.inOffice} in office · ${counts.wfh} WFH · ${counts.onLeave} leave`,
    },
    {
      id: 'leave',
      title: 'Available Leave Balance',
      Icon: CalendarDays,
      value: (
        <>
          {casualRemaining + sickRemaining + earnedRemaining}{' '}
          <span className="text-sm font-normal text-slate-500">days</span>
        </>
      ),
      subtitle: `Casual ${casualRemaining} · Sick ${sickRemaining} · Earned ${earnedRemaining}${
        leaveBalance.appliedLevel ? ` · ${leaveBalance.appliedLevel}` : ''
      }`,
    },
    {
      id: 'wfh',
      title: 'WFH Days This Month',
      Icon: Laptop,
      value: (
        <>
          {leaveBalance.wfhUsedThisMonth}{' '}
          <span className="text-sm font-normal text-slate-500">days</span>
        </>
      ),
      subtitle: user.isWfhExempt
        ? 'Permanent WFH exemption'
        : 'Standard premises policy',
    },
    {
      id: 'requests',
      title:
        user.role === 'ADMIN' || user.role === 'HR'
          ? 'Pending Approvals'
          : 'My Pending Requests',
      Icon: Receipt,
      value: pendingLeavesCount + pendingWfhCount,
      subtitle: `${pendingLeavesCount} leaves · ${pendingWfhCount} WFH requests`,
    },
  ];

  const selectedMobileKpi = kpiCards.find((card) => card.id === activeMobileKpi) ?? null;

  return (
    <div className="space-y-6 min-w-0">
      {/* Greeting Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">
            {user.department} · {user.designation} · {user.employeeCode}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-1">
            Welcome back, {user.fullName.split(' ')[0]}
          </h1>
        </div>
        <div ref={quickActionsRef} className="flex flex-wrap items-center gap-2">
          {(
            [
              {
                id: 'leave',
                label: 'Apply Leave',
                onTrigger: () => onNavigate('attendance', 'leaves'),
              },
              {
                id: 'wfh',
                label: 'Raise WFH Request',
                onTrigger: () => onNavigate('attendance', 'wfh'),
              },
              {
                id: 'payroll',
                label: 'View Salary Slip',
                onTrigger: () => onNavigate('payroll'),
              },
            ] as const
          ).map(({ id, label, onTrigger }) => {
            const isHighlighted = activeQuickAction === id;
            return (
              <button
                key={id}
                type="button"
                onPointerDown={() => setActiveQuickAction(id)}
                onPointerCancel={() => setActiveQuickAction(null)}
                onClick={() => {
                  setActiveQuickAction(id);
                  onTrigger();
                }}
                className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/20 ${
                  isHighlighted
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Primary Focal Anchor: Geofenced Web Clock-In / Clock-Out */}
      <GeofenceWidget
        token={token}
        user={user}
        settings={settings}
        todayAttendance={todayAttendance}
        isWfhAllowedToday={isWfhAllowedToday}
        onUpdated={onRefresh}
        onOpenWfhTab={() => onNavigate('attendance', 'wfh')}
      />

      {/* Mobile KPI Strip: Icons only until tapped */}
      <div className="sm:hidden space-y-3">
        <div className="grid grid-cols-4 gap-2.5">
          {kpiCards.map(({ id, title, Icon }) => {
            const isSelected = activeMobileKpi === id;
            return (
              <button
                key={id}
                type="button"
                aria-label={title}
                aria-expanded={isSelected}
                onClick={() => setActiveMobileKpi((prev) => (prev === id ? null : id))}
                className={`min-h-[48px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#081116] text-teal-400 border-slate-800 shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                }`}
              >
                <Icon className="w-5 h-5" />
              </button>
            );
          })}
        </div>

        {selectedMobileKpi && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-medium">{selectedMobileKpi.title}</span>
              <button
                type="button"
                aria-label={`Close ${selectedMobileKpi.title}`}
                onClick={() => setActiveMobileKpi(null)}
                className="p-1.5 -m-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {selectedMobileKpi.value}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {selectedMobileKpi.subtitle}
            </p>
          </div>
        )}
      </div>

      {/* Tablet & Desktop 4-Column KPI Strip */}
      <div className="hidden sm:grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map(({ id, title, Icon, value, subtitle }) => (
          <div key={id} className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{title}</span>
              <Icon className="w-4 h-4 text-slate-400" />
            </div>
            <p className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
              {value}
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {subtitle}
            </p>
          </div>
        ))}
      </div>

      {/* Main Content Split: Team Today & Announcements + Holidays */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Team Today Snapshot (Basic public info only) */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 min-w-0">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Who Is In Today
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live presence across {settings.companyName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('directory')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
            >
              Full Directory
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {teamSnapshot.map((member) => {
              const badge = PRESENCE_LABEL[member.todayStatus];
              return (
                <div
                  key={member.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <EmployeeAvatar
                      avatarUrl={member.avatarUrl}
                      gender={member.gender}
                      name={member.fullName}
                      className="w-9 h-9 rounded-full border border-slate-200 shrink-0"
                      emojiTextClass="text-base"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {member.fullName}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {member.designation} · {member.department}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="hidden sm:inline text-xs font-mono text-slate-400">
                      {member.employeeCode}
                    </span>
                    <span
                      className={`px-2.5 py-1 rounded-md border text-xs font-medium ${badge.cls}`}
                    >
                      {badge.text}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Announcements & Holidays */}
        <div className="space-y-6 min-w-0">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-blue-600" />
                Announcements
              </h2>
            </div>
            <div className="space-y-4">
              {announcements.slice(0, 3).map((ann) => (
                <div
                  key={ann.id}
                  className="pb-4 border-b border-slate-100 last:border-0 last:pb-0"
                >
                  <p className="text-xs text-slate-500">
                    {ann.category} · {ann.authorName}
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900 mt-1">
                    {ann.title}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {ann.body}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Upcoming Holidays
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('directory', 'holidays')}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                Calendar
              </button>
            </div>
            {upcomingHolidays.length === 0 ? (
              <p className="text-xs text-slate-500">No upcoming holidays this year.</p>
            ) : (
              <div className="space-y-3">
                {upcomingHolidays.map((hol) => (
                  <div
                    key={hol.id}
                    className="flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{hol.name}</p>
                      <p className="text-slate-500">{hol.type}</p>
                    </div>
                    <span className="font-mono text-slate-700 tabular-nums">
                      {hol.date}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {(user.role === 'ADMIN' || user.role === 'HR') && (
            <button
              type="button"
              onClick={() => onNavigate('attendance', 'calendar')}
              className="w-full p-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-left flex items-center justify-between transition-colors cursor-pointer"
            >
              <div>
                <p className="text-xs text-slate-300">HR Monthly Register</p>
                <p className="text-sm font-semibold mt-0.5">
                  Export Attendance Excel (.xlsx)
                </p>
              </div>
              <FileSpreadsheet className="w-5 h-5 text-emerald-400 shrink-0" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
