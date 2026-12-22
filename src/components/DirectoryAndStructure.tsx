import React, { useEffect, useState } from 'react';
import {
  Award,
  Building,
  CalendarDays,
  GitBranch,
  Mail,
  MapPin,
  PartyPopper,
  Phone,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import type {
  Department,
  Holiday,
  OfficeBranch,
  OfficeSettings,
  PublicEmployee,
} from '../types';
import { EmployeeAvatar } from './EmployeeAvatar';
import { getWorkAnniversaryInfo } from './WorkAnniversaryModal';

interface DirectoryAndStructureProps {
  employees: PublicEmployee[];
  departments: Department[];
  branches: OfficeBranch[];
  holidays: Holiday[];
  settings: OfficeSettings;
  initialSubTab?: string;
}

export const DirectoryAndStructure: React.FC<DirectoryAndStructureProps> = ({
  employees,
  departments,
  branches,
  holidays,
  settings,
  initialSubTab,
}) => {
  const [subTab, setSubTab] = useState<'people' | 'org' | 'structure' | 'holidays'>(
    (initialSubTab as 'people' | 'org' | 'structure' | 'holidays') || 'people'
  );
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [selectedPeer, setSelectedPeer] = useState<PublicEmployee | null>(null);

  useEffect(() => {
    if (
      initialSubTab === 'people' ||
      initialSubTab === 'org' ||
      initialSubTab === 'structure' ||
      initialSubTab === 'holidays'
    ) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const anniversaryTodayList = employees
    .filter((emp) => emp.status === 'ACTIVE')
    .map((emp) => ({ emp, info: getWorkAnniversaryInfo(emp.joiningDate) }))
    .filter(({ info }) => info.isAnniversaryToday);

  const filteredEmployees = employees.filter((emp) => {
    if (deptFilter !== 'ALL' && emp.department !== deptFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      emp.fullName.toLowerCase().includes(q) ||
      emp.employeeCode.toLowerCase().includes(q) ||
      emp.designation.toLowerCase().includes(q) ||
      emp.department.toLowerCase().includes(q)
    );
  });

  // Org tree roots (those with no manager or manager not found)
  const roots = employees.filter(
    (e) =>
      !e.reportingManagerId ||
      !employees.some((m) => m.id === e.reportingManagerId)
  );

  const renderOrgNode = (emp: PublicEmployee, depth = 0) => {
    const reports = employees.filter((e) => e.reportingManagerId === emp.id);
    return (
      <div key={emp.id} className={depth > 0 ? 'ml-3 sm:ml-10 mt-3 pl-3 sm:pl-4 border-l border-slate-200 min-w-0' : 'min-w-0'}>
        <button
          type="button"
          onClick={() => setSelectedPeer(emp)}
          className="w-full sm:w-auto sm:min-w-[280px] text-left p-3.5 rounded-xl bg-white border border-slate-200 hover:border-blue-400 transition-colors flex items-center gap-3 cursor-pointer"
        >
          <EmployeeAvatar
            avatarUrl={emp.avatarUrl}
            gender={emp.gender}
            name={emp.fullName}
            className="w-10 h-10 rounded-full border border-slate-200 shrink-0"
            emojiTextClass="text-lg"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 truncate">
              {emp.fullName}
            </p>
            <p className="text-xs text-slate-500 truncate">
              {emp.designation} · {emp.department}
            </p>
            <p className="text-[11px] font-mono text-slate-400 mt-0.5">
              {emp.employeeCode} · {reports.length} direct reports
            </p>
          </div>
        </button>
        {reports.map((child) => renderOrgNode(child, depth + 1))}
      </div>
    );
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Team Directory & Office Structure
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Colleague profiles, reporting hierarchy, departments, branches, and
            holiday calendar. Salary records remain strictly private.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
          {[
            { id: 'people', label: 'Employee Directory' },
            { id: 'org', label: 'Org Chart' },
            { id: 'structure', label: 'Departments & Offices' },
            { id: 'holidays', label: 'Holidays & Policies' },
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

      {anniversaryTodayList.length > 0 && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <PartyPopper className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-amber-950">
                Work Anniversary Celebration Today
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                {anniversaryTodayList
                  .map(
                    ({ emp, info }) =>
                      `${emp.fullName} (${info.ordinal} anniversary)`
                  )
                  .join(' · ')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {anniversaryTodayList.map(({ emp, info }) => (
              <button
                key={emp.id}
                type="button"
                onClick={() => setSelectedPeer(emp)}
                className="px-2.5 py-1 rounded-md bg-white hover:bg-amber-100/60 border border-amber-300 text-[11px] font-semibold text-amber-900 inline-flex items-center gap-1 cursor-pointer"
              >
                <Award className="w-3 h-3 text-amber-600" />
                {emp.fullName.split(' ')[0]} · {info.ordinal}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* TAB 1: Employee Directory */}
      {subTab === 'people' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, Employee ID, or role..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="min-w-0 flex-1 sm:flex-initial w-full sm:w-auto max-w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>
              <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                {filteredEmployees.length} colleagues
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredEmployees.map((emp) => {
              const empAnniversary =
                emp.status === 'ACTIVE'
                  ? getWorkAnniversaryInfo(emp.joiningDate)
                  : null;
              return (
                <button
                  key={emp.id}
                  type="button"
                  onClick={() => setSelectedPeer(emp)}
                  className={`text-left bg-white rounded-xl p-5 transition-colors cursor-pointer border ${
                    empAnniversary?.isAnniversaryToday
                      ? 'border-amber-300 ring-1 ring-amber-200/80 hover:border-amber-400'
                      : 'border-slate-200 hover:border-blue-400'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <EmployeeAvatar
                      avatarUrl={emp.avatarUrl}
                      gender={emp.gender}
                      name={emp.fullName}
                      className="w-12 h-12 rounded-full border border-slate-200 shrink-0"
                      emojiTextClass="text-xl"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 truncate">
                          {emp.fullName}
                        </h3>
                        <span className="font-mono text-[11px] text-slate-500 shrink-0">
                          {emp.employeeCode}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 truncate mt-0.5">
                        {emp.designation}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5 truncate">
                        {emp.department} · {emp.workMode}
                      </p>
                      {empAnniversary?.isAnniversaryToday && (
                        <span className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                          <PartyPopper className="w-3 h-3 text-amber-600" />
                          {empAnniversary.ordinal} Work Anniversary Today
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                    <span className="truncate">{emp.officeBranch}</span>
                    <span className="text-blue-600 font-medium shrink-0">
                      View Basic Info
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Org Hierarchy */}
      {subTab === 'org' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <GitBranch className="w-4 h-4 text-blue-600" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Reporting Structure
            </h2>
          </div>
          <div className="space-y-4 overflow-x-auto pb-2">
            {roots.map((root) => renderOrgNode(root, 0))}
          </div>
        </div>
      )}

      {/* TAB 3: Departments & Office Branches */}
      {subTab === 'structure' && (
        <div className="space-y-6">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 mb-3 flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              Company Departments ({departments.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {departments.map((dept) => {
                const count = employees.filter(
                  (e) => e.department === dept.name
                ).length;
                return (
                  <div
                    key={dept.id}
                    className="bg-white border border-slate-200 rounded-xl p-5"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        {dept.name}
                      </h3>
                      <span className="font-mono text-xs text-slate-500">
                        {dept.code} · {count} members
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                      {dept.description}
                    </p>
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                      <span>Lead: {dept.headName}</span>
                      <span>
                        {dept.wing?.trim()
                          ? `${dept.level} · ${dept.wing}`
                          : dept.level || dept.floorZone}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 mb-3 flex items-center gap-2">
              <Building className="w-4 h-4 text-blue-600" />
              Office Locations & Workspaces
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {branches.map((branch) => (
                <div
                  key={branch.id}
                  className="bg-white border border-slate-200 rounded-xl p-5"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      {branch.name}
                    </h3>
                    <span className="text-xs font-medium text-slate-500 tabular-nums">
                      Capacity {branch.capacity}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1.5 flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                    <span>{branch.address}</span>
                  </p>
                  <p className="text-xs text-slate-500 mt-3">
                    Facilities: {branch.facilities.join(' · ')}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Holidays & Policies */}
      {subTab === 'holidays' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden min-w-0">
            <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-blue-600" />
              <h2 className="font-display text-base font-semibold text-slate-900">
                Official Holiday Calendar
              </h2>
            </div>
            <div className="overflow-x-auto max-w-full">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 sm:py-3 sm:px-5 font-semibold">Date</th>
                    <th className="py-2.5 px-3 sm:py-3 sm:px-5 font-semibold">Occasion</th>
                    <th className="py-2.5 px-3 sm:py-3 sm:px-5 font-semibold">Classification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {holidays.map((hol) => (
                    <tr key={hol.id}>
                      <td className="py-2.5 px-3 sm:py-3 sm:px-5 font-mono text-slate-800 tabular-nums whitespace-nowrap">
                        {hol.date}
                      </td>
                      <td className="py-2.5 px-3 sm:py-3 sm:px-5 font-semibold text-slate-900">
                        {hol.name}
                      </td>
                      <td className="py-2.5 px-3 sm:py-3 sm:px-5 text-slate-600">{hol.type}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4 min-w-0">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Workplace Policies
            </h2>
            <div className="text-xs text-slate-600 space-y-3 leading-relaxed">
              <div className="pb-3 border-b border-slate-100">
                <p className="font-semibold text-slate-900">
                  Premises Geofence ({settings.radiusMeters}m Circle)
                </p>
                <p className="mt-1">
                  Onsite employees must check in and out within{' '}
                  {settings.radiusMeters} meters of {settings.headquartersName}.
                </p>
              </div>
              <div className="pb-3 border-b border-slate-100">
                <p className="font-semibold text-slate-900">
                  Shift & Late Login Rule
                </p>
                <p className="mt-1 tabular-nums">
                  Standard shift runs {settings.shiftStartTime} –{' '}
                  {settings.shiftEndTime}. Check-ins after{' '}
                  {settings.lateCutoffTime} are marked Late Login.
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-900">
                  Confidentiality Notice
                </p>
                <p className="mt-1">
                  Peer directory displays work contact and reporting hierarchy
                  only. Compensation records are private to each employee and
                  Admin.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Colleague Basic Profile Modal (Zero Salary Info) */}
      {selectedPeer && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <EmployeeAvatar
                  avatarUrl={selectedPeer.avatarUrl}
                  gender={selectedPeer.gender}
                  name={selectedPeer.fullName}
                  className="w-16 h-16 rounded-full border border-slate-200 shrink-0"
                  emojiTextClass="text-3xl"
                />
                <div>
                  <p className="text-xs font-mono text-slate-500">
                    {selectedPeer.employeeCode} · {selectedPeer.role}
                  </p>
                  <h3 className="font-display text-xl font-bold text-slate-900">
                    {selectedPeer.fullName}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {selectedPeer.designation} · {selectedPeer.department}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPeer(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Close profile dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border-t border-slate-100 pt-5">
              <div>
                <p className="text-slate-400">Work Email</p>
                <p className="font-medium text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  {selectedPeer.email}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Work Phone</p>
                <p className="font-medium text-slate-900 mt-0.5 flex items-center gap-1.5 tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  {selectedPeer.phone}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Reporting Manager</p>
                <p className="font-medium text-slate-900 mt-0.5">
                  {selectedPeer.reportingManagerName}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Office Location</p>
                <p className="font-medium text-slate-900 mt-0.5">
                  {selectedPeer.officeBranch}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Work Mode & Shift</p>
                <p className="font-medium text-slate-900 mt-0.5 tabular-nums">
                  {selectedPeer.workMode} ({selectedPeer.shiftStartTime}–
                  {selectedPeer.shiftEndTime})
                </p>
              </div>
              <div>
                <p className="text-slate-400">Joining Date</p>
                <p className="font-mono font-medium text-slate-900 mt-0.5 tabular-nums">
                  {selectedPeer.joiningDate}
                </p>
              </div>
            </div>

            <div className="mt-5 p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2 text-xs text-slate-500">
              <Shield className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                Compensation and personal tax records are hidden in peer directory
                views.
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
