import React, { useState } from 'react';
import {
  Briefcase,
  Building2,
  CalendarDays,
  Check,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  FileBadge2,
  Globe,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  Department,
  OfficeBranch,
  OfficeSettings,
  PrivateEmployee,
  PublicEmployee,
} from '../types';

interface CompanyDetailsViewProps {
  user: PrivateEmployee;
  settings: OfficeSettings;
  branches: OfficeBranch[];
  departments: Department[];
  employees: PublicEmployee[];
  onEditInAdmin?: () => void;
}

const WEEKDAY_LABELS = [
  { day: 1, short: 'Mon' },
  { day: 2, short: 'Tue' },
  { day: 3, short: 'Wed' },
  { day: 4, short: 'Thu' },
  { day: 5, short: 'Fri' },
  { day: 6, short: 'Sat' },
  { day: 0, short: 'Sun' },
];

function getSafeWebsiteHref(raw?: string): string | null {
  const val = (raw || '').trim();
  if (!val) return null;
  const candidate = /^https?:\/\//i.test(val) ? val : `https://${val}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const CompanyDetailsView: React.FC<CompanyDetailsViewProps> = ({
  user,
  settings,
  branches,
  departments,
  employees,
  onEditInAdmin,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const safeWebsiteHref = getSafeWebsiteHref(settings.website);
  const workingDays = Array.isArray(settings.workingDays) && settings.workingDays.length > 0
    ? settings.workingDays
    : [1, 2, 3, 4, 5];

  const handleCopy = (key: string, value?: string) => {
    if (!value?.trim()) return;
    navigator.clipboard?.writeText(value.trim());
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const statutoryItems = [
    { key: 'pan', label: 'Company PAN', value: settings.companyPanNumber },
    { key: 'tan', label: 'TAN (TDS Account)', value: settings.tanNumber },
    { key: 'gst', label: 'GSTIN', value: settings.gstNumber },
    { key: 'cin', label: 'CIN / Registration No.', value: settings.cinNumber },
  ];

  return (
    <div className="space-y-6">
      {/* Identity Banner */}
      <div className="bg-[#081116] text-white rounded-2xl p-6 sm:p-8 border border-slate-800 relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-teal-500/15 border border-teal-500/30 text-teal-300 text-[11px] font-mono font-semibold">
                <Building2 className="w-3.5 h-3.5" />
                {settings.companyCode || 'COMPANY'}
              </span>
              {settings.companyType && (
                <span className="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-medium">
                  {settings.companyType}
                </span>
              )}
              {settings.industry && (
                <span className="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-300 text-[11px]">
                  {settings.industry}
                </span>
              )}
              {settings.foundedYear && (
                <span className="px-2.5 py-1 rounded-md bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-mono">
                  Est. {settings.foundedYear}
                </span>
              )}
            </div>

            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {settings.companyName}
              </h1>
              {settings.legalName &&
                settings.legalName.trim().toLowerCase() !==
                  settings.companyName.trim().toLowerCase() && (
                  <p className="text-xs text-slate-400 mt-1">
                    Registered Legal Entity: <span className="text-slate-200 font-medium">{settings.legalName}</span>
                  </p>
                )}
              {settings.tagline && (
                <p className="text-sm text-teal-300/90 mt-1.5 font-medium">
                  {settings.tagline}
                </p>
              )}
            </div>

            {settings.aboutCompany ? (
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed pt-1">
                {settings.aboutCompany}
              </p>
            ) : (
              <p className="text-xs text-slate-400 pt-1">
                Official organization profile, headquarters, statutory registrations, and work schedule configured for {settings.companyName}.
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-start lg:items-end gap-3 shrink-0">
            {user.role === 'ADMIN' && onEditInAdmin && (
              <button
                type="button"
                onClick={onEditInAdmin}
                className="px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit Company Details
              </button>
            )}
          </div>
        </div>

        {/* Snapshot Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-slate-800/90">
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl px-4 py-3">
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-teal-400" />
              Active Staff
            </p>
            <p className="font-mono text-lg font-bold text-white mt-1 tabular-nums">
              {employees.length}
            </p>
          </div>
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl px-4 py-3">
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-teal-400" />
              Departments
            </p>
            <p className="font-mono text-lg font-bold text-white mt-1 tabular-nums">
              {departments.length}
            </p>
          </div>
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl px-4 py-3">
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-teal-400" />
              Office Locations
            </p>
            <p className="font-mono text-lg font-bold text-white mt-1 tabular-nums">
              {branches.length}
            </p>
          </div>
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl px-4 py-3">
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-teal-400" />
              Standard Shift
            </p>
            <p className="font-mono text-sm sm:text-base font-bold text-white mt-1 tabular-nums">
              {settings.shiftStartTime} – {settings.shiftEndTime}
            </p>
          </div>
        </div>
      </div>

      {/* Corporate Identity & Statutory Registrations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-teal-600" />
              Corporate Profile &amp; Contact
            </h2>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <dt className="text-slate-500 mb-0.5">Registered Legal Name</dt>
              <dd className="font-semibold text-slate-900">
                {settings.legalName || settings.companyName}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 mb-0.5">Entity Type</dt>
              <dd className="font-semibold text-slate-900">
                {settings.companyType || 'Not specified'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 mb-0.5">Industry Sector</dt>
              <dd className="font-semibold text-slate-900">
                {settings.industry || 'Not specified'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 mb-0.5">Founded Year</dt>
              <dd className="font-mono font-semibold text-slate-900">
                {settings.foundedYear || 'Not specified'}
              </dd>
            </div>
            <div className="sm:col-span-2 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <dt className="text-slate-500 mb-1 flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-slate-400" />
                  Website
                </dt>
                <dd>
                  {safeWebsiteHref ? (
                    <a
                      href={safeWebsiteHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 break-all"
                    >
                      {settings.website}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ) : (
                    <span className="text-slate-400">Not specified</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 mb-1 flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  HR / Support Email
                </dt>
                <dd>
                  {settings.supportEmail ? (
                    <a
                      href={`mailto:${settings.supportEmail}`}
                      className="font-mono font-medium text-teal-700 hover:text-teal-800 break-all"
                    >
                      {settings.supportEmail}
                    </a>
                  ) : (
                    <span className="text-slate-400">Not specified</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 mb-1 flex items-center gap-1">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  Official Phone
                </dt>
                <dd className="font-mono font-medium text-slate-900">
                  {settings.contactPhone || (
                    <span className="font-sans font-normal text-slate-400">
                      Not specified
                    </span>
                  )}
                </dd>
              </div>
            </div>
          </dl>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <FileBadge2 className="w-4 h-4 text-teal-600" />
              Statutory &amp; Tax Registrations
            </h2>
            <span className="text-[11px] font-mono text-slate-500">
              Code: {settings.companyCode || '—'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {statutoryItems.map((item) => {
              const hasValue = Boolean(item.value && item.value.trim());
              return (
                <div
                  key={item.key}
                  className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-500">{item.label}</p>
                    <p
                      className={`text-xs mt-0.5 truncate ${
                        hasValue
                          ? 'font-mono font-semibold text-slate-900'
                          : 'text-slate-400'
                      }`}
                    >
                      {hasValue ? item.value : 'Not configured'}
                    </p>
                  </div>
                  {hasValue && (
                    <button
                      type="button"
                      onClick={() => handleCopy(item.key, item.value)}
                      className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 shrink-0 cursor-pointer"
                      title={`Copy ${item.label}`}
                    >
                      {copiedKey === item.key ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-[11px] text-slate-500 flex items-center gap-1.5 pt-1">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            Statutory identifiers are displayed for payslip reference, reimbursements, and official employee records.
          </p>
        </div>
      </div>

      {/* Headquarters, Shift Policy & Office Branches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-teal-600" />
              Headquarters &amp; Attendance Policy
            </h2>
            <span className="px-2 py-0.5 rounded-md bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-mono font-semibold">
              {settings.radiusMeters}m geofence
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <p className="font-semibold text-slate-900">
                {settings.headquartersName}
              </p>
              <p className="text-slate-600 mt-1 leading-relaxed">
                {settings.address}
              </p>
              <p className="font-mono text-[11px] text-slate-500 mt-2">
                GPS: {settings.latitude.toFixed(6)}, {settings.longitude.toFixed(6)} · Radius {settings.radiusMeters}m
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-lg border border-slate-200">
                <p className="text-[11px] text-slate-500">Shift Start</p>
                <p className="font-mono font-bold text-slate-900 mt-0.5">
                  {settings.shiftStartTime}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-slate-200">
                <p className="text-[11px] text-slate-500">Late Cutoff</p>
                <p className="font-mono font-bold text-amber-700 mt-0.5">
                  {settings.lateCutoffTime}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-slate-200">
                <p className="text-[11px] text-slate-500">Shift End</p>
                <p className="font-mono font-bold text-slate-900 mt-0.5">
                  {settings.shiftEndTime}
                </p>
              </div>
            </div>

            <div className="pt-1">
              <p className="text-[11px] font-medium text-slate-600 mb-2 flex items-center gap-1.5">
                <CalendarDays className="w-3.5 h-3.5 text-teal-600" />
                Scheduled Working Days
              </p>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_LABELS.map((w) => {
                  const active = workingDays.includes(w.day);
                  return (
                    <span
                      key={w.day}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border ${
                        active
                          ? 'bg-teal-50 border-teal-200 text-teal-800'
                          : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}
                    >
                      {w.short}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-teal-600" />
              Office Branches &amp; Locations ({branches.length})
            </h2>
          </div>

          {branches.length === 0 ? (
            <p className="text-xs text-slate-500">
              No additional branches registered beyond headquarters.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {branches.map((branch) => (
                <div
                  key={branch.id}
                  className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-slate-900 truncate">
                        {branch.name}
                      </span>
                      {branch.isHeadquarters && (
                        <span className="px-2 py-0.5 rounded-md bg-teal-600 text-white text-[10px] font-semibold shrink-0">
                          HQ
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-slate-600 shrink-0">
                      {branch.city} · {branch.capacity} seats
                    </span>
                  </div>
                  <p className="text-slate-600 text-[11px] leading-relaxed">
                    {branch.address}
                  </p>
                </div>
              ))}
            </div>
          )}

          {user.role !== 'ADMIN' && (
            <p className="text-[11px] text-slate-400 pt-1">
              Company profile and premises settings are maintained by your Workspace Administrator in Admin Console.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
