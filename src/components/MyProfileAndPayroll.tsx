import React, { useEffect, useState } from 'react';
import {
  Building2,
  Camera,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  Lock,
  Mail,
  MapPin,
  PartyPopper,
  Pencil,
  Phone,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { Gender, OfficeBranch, OfficeSettings, PrivateEmployee } from '../types';
import { ApiError, apiFetch, formatCurrency } from '../lib/api';
import {
  computePayrollAndTaxStatement,
  type PayrollAndTaxStatement,
} from '../lib/payrollTaxEngine';
import {
  downloadSalarySlipPdf,
  downloadTaxComputationPdf,
} from '../lib/payslipPdf';
import {
  IncomeTaxComputationSheet,
  SalaryDetailsSlipCard,
} from './SalarySlipStatementView';
import {
  EmployeeAvatar,
  getGenderEmojiPlaceholder,
  isEmojiPlaceholder,
  readAvatarFileAsDataUrl,
} from './EmployeeAvatar';
import { getWorkAnniversaryInfo } from './WorkAnniversaryModal';

interface MyProfileAndPayrollProps {
  token: string;
  user: PrivateEmployee;
  settings: OfficeSettings;
  branches: OfficeBranch[];
  onRefresh: () => void;
  onCelebrateAnniversary?: () => void;
}

const EXAMPLES = {
  gender: 'Male / Female',
  nationality: 'Indian',
  personalEmail: 'personal.name@gmail.com',
  officeBranch: 'Bengaluru HQ — Nexus Tower',
  address: 'Flat 402, Green Park Residency, MG Road, Bengaluru 560038',
  bloodGroup: 'O+',
  emergencyContactName: 'Rajesh Sharma',
  emergencyContactPhone: '+91 98765 00000',
};

function formatGenderLabel(gender?: Gender): string {
  if (gender === 'MALE') return 'Male';
  if (gender === 'FEMALE') return 'Female';
  if (gender === 'OTHER') return 'Other';
  if (gender === 'PREFER_NOT_TO_SAY') return 'Prefer not to say';
  return '';
}

export const MyProfileAndPayroll: React.FC<MyProfileAndPayrollProps> = ({
  token,
  user,
  settings,
  branches,
  onRefresh,
  onCelebrateAnniversary,
}) => {
  const anniversary = getWorkAnniversaryInfo(user.joiningDate);
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [slipMonth, setSlipMonth] = useState(defaultMonth);
  const [payrollView, setPayrollView] = useState<'SLIP' | 'TAX'>('SLIP');
  const [statement, setStatement] = useState<PayrollAndTaxStatement | null>(() =>
    user.salary ? computePayrollAndTaxStatement({ employee: user, slipMonth: defaultMonth }) : null
  );
  const [loadingStatement, setLoadingStatement] = useState(false);

  const [editingShared, setEditingShared] = useState(false);
  const [saving, setSaving] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const [draft, setDraft] = useState({
    avatarUrl: user.avatarUrl || getGenderEmojiPlaceholder(user.gender),
    gender: (user.gender || '') as Gender | '',
    nationality: user.nationality || '',
    personalEmail: user.personalEmail || '',
    officeBranch: user.officeBranch || '',
    address: user.address || '',
    bloodGroup: user.bloodGroup || '',
    emergencyContactName: user.emergencyContactName || '',
    emergencyContactPhone: user.emergencyContactPhone || '',
  });

  useEffect(() => {
    setDraft({
      avatarUrl: user.avatarUrl || getGenderEmojiPlaceholder(user.gender),
      gender: (user.gender || '') as Gender | '',
      nationality: user.nationality || '',
      personalEmail: user.personalEmail || '',
      officeBranch: user.officeBranch || '',
      address: user.address || '',
      bloodGroup: user.bloodGroup || '',
      emergencyContactName: user.emergencyContactName || '',
      emergencyContactPhone: user.emergencyContactPhone || '',
    });
    setAvatarError(null);
  }, [user]);

  useEffect(() => {
    if (!user.salary) {
      setStatement(null);
      return;
    }
    let active = true;
    const optimistic = computePayrollAndTaxStatement({
      employee: user,
      slipMonth,
    });
    setStatement(optimistic);
    setLoadingStatement(true);
    apiFetch<{ statement: PayrollAndTaxStatement }>(
      `/api/payroll/statement?month=${encodeURIComponent(slipMonth)}`,
      token
    )
      .then((res) => {
        if (active && res.statement) {
          setStatement(res.statement);
        }
      })
      .catch(() => {
        // Fallback to local engine calculation if endpoint transient error occurs
      })
      .finally(() => {
        if (active) setLoadingStatement(false);
      });
    return () => {
      active = false;
    };
  }, [token, slipMonth, user]);

  const sal = user.salary;
  const activeStatement =
    statement ||
    (sal ? computePayrollAndTaxStatement({ employee: user, slipMonth }) : null);
  const netPay = activeStatement ? activeStatement.payslip.netSalaryPayable : 0;

  const branchOptions = Array.from(
    new Set([
      ...branches.map((b) => b.name),
      ...(user.officeBranch ? [user.officeBranch] : []),
    ])
  );

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarError(null);
    try {
      const dataUrl = await readAvatarFileAsDataUrl(file);
      setDraft((prev) => ({ ...prev, avatarUrl: dataUrl }));
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : 'Could not load image file.'
      );
    }
  };

  const handleGenderChange = (nextGender: Gender | '') => {
    setDraft((prev) => ({
      ...prev,
      gender: nextGender,
      avatarUrl: isEmojiPlaceholder(prev.avatarUrl)
        ? getGenderEmojiPlaceholder(nextGender || undefined)
        : prev.avatarUrl,
    }));
  };

  const handleSaveSharedDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    const payload = JSON.stringify({
      avatarUrl: draft.avatarUrl,
      gender: draft.gender,
      nationality: draft.nationality.trim(),
      personalEmail: draft.personalEmail.trim(),
      officeBranch: draft.officeBranch.trim(),
      address: draft.address.trim(),
      bloodGroup: draft.bloodGroup.trim(),
      emergencyContactName: draft.emergencyContactName.trim(),
      emergencyContactPhone: draft.emergencyContactPhone.trim(),
      editedFields: [
        'avatarUrl',
        'gender',
        'nationality',
        'personalEmail',
        'officeBranch',
        'address',
        'bloodGroup',
        'emergencyContactName',
        'emergencyContactPhone',
      ],
    });
    try {
      try {
        await apiFetch('/api/me/shared-details', token, {
          method: 'POST',
          body: payload,
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          await apiFetch('/api/me/shared-details', token, {
            method: 'PUT',
            body: payload,
          });
        } else {
          throw err;
        }
      }
      setEditingShared(false);
      setFeedback({
        type: 'ok',
        text: 'Details shared with company saved. Official email, joining phone, PAN, Aadhaar, and UAN remain locked.',
      });
      onRefresh();
    } catch (err) {
      const msg =
        err instanceof ApiError && err.status === 404 && err.message.startsWith('Request failed')
          ? 'Save endpoint returned 404. Please stop any previous Node server on port 3000 and restart with "npm run dev".'
          : err instanceof Error
          ? err.message
          : 'Failed to save details.';
      setFeedback({
        type: 'err',
        text: msg,
      });
    } finally {
      setSaving(false);
    }
  };

  const renderValueOrExample = (value: string | undefined, example: string) => {
    const trimmed = (value || '').trim();
    if (trimmed) {
      return <span className="text-slate-900">{trimmed}</span>;
    }
    return (
      <span className="text-slate-400 italic font-normal">
        Example: {example}
      </span>
    );
  };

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
          <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>Role, salary, official email, joining phone, PAN, Aadhaar & UAN are locked</span>
        </div>
      </div>

      {anniversary.isAnniversaryToday && (
        <div className="bg-gradient-to-r from-teal-700 via-teal-600 to-emerald-600 text-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <p className="font-display text-base font-bold">
                Happy {anniversary.ordinal} Work Anniversary!
              </p>
              <p className="text-xs text-teal-50 mt-0.5">
                Celebrating {anniversary.years}{' '}
                {anniversary.years === 1 ? 'year' : 'years'} with{' '}
                {settings.companyName} (Actual DOJ:{' '}
                <span className="font-mono font-semibold">{user.joiningDate}</span>).
              </p>
            </div>
          </div>
          {onCelebrateAnniversary && (
            <button
              type="button"
              onClick={onCelebrateAnniversary}
              className="px-4 py-2 rounded-lg bg-white text-teal-800 hover:bg-teal-50 text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-center shrink-0 cursor-pointer"
            >
              <PartyPopper className="w-4 h-4" />
              Celebrate with Confetti
            </button>
          )}
        </div>
      )}

      {/* Top Profile Identity Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <EmployeeAvatar
            avatarUrl={user.avatarUrl}
            gender={user.gender}
            name={user.fullName}
            className="w-16 h-16 rounded-full border border-slate-200 shrink-0"
            emojiTextClass="text-3xl"
          />
          <div>
            <p className="text-xs font-mono text-teal-600 font-semibold">
              {user.employeeCode} · {user.role}
            </p>
            <h2 className="font-display text-xl font-bold text-slate-900 mt-0.5">
              {user.fullName}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {user.designation} · {user.department} · DOJ {user.joiningDate}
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
        {/* Shared Personal & Emergency Information (Editable except locked fields) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <User className="w-4 h-4 text-teal-600" />
              Details Shared With Company
            </h3>
            {!editingShared && (
              <button
                type="button"
                onClick={() => {
                  setFeedback(null);
                  setEditingShared(true);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                Edit
              </button>
            )}
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-lg border text-xs font-medium flex items-start justify-between gap-2 ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <div className="flex items-start gap-1.5">
                {feedback.type === 'ok' && (
                  <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                )}
                <span>{feedback.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!editingShared ? (
            <div className="space-y-3.5 text-xs">
              <div className="flex items-center justify-center pb-3 border-b border-slate-100">
                <EmployeeAvatar
                  avatarUrl={user.avatarUrl}
                  gender={user.gender}
                  name={user.fullName}
                  className="w-14 h-14 rounded-full border border-slate-200 shrink-0"
                  emojiTextClass="text-2xl"
                />
              </div>
              <div>
                <p className="text-slate-400 flex items-center justify-between">
                  <span>Official Email</span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                    <Lock className="w-2.5 h-2.5" />
                    Locked
                  </span>
                </p>
                <p className="font-medium text-slate-900 mt-0.5 flex items-center gap-1.5 min-w-0">
                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="break-all">{user.email}</span>
                </p>
              </div>
              <div>
                <p className="text-slate-400">Personal Email</p>
                <p className="font-medium mt-0.5 break-all">
                  {renderValueOrExample(user.personalEmail, EXAMPLES.personalEmail)}
                </p>
              </div>
              <div>
                <p className="text-slate-400 flex items-center justify-between">
                  <span>Phone Number (Initial Joining)</span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                    <Lock className="w-2.5 h-2.5" />
                    Locked
                  </span>
                </p>
                <p className="font-medium text-slate-900 mt-0.5 flex items-center gap-1.5 tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  {user.phone}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Office Branch</p>
                <p className="font-medium text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  <span>
                    {renderValueOrExample(user.officeBranch, EXAMPLES.officeBranch)}
                  </span>
                </p>
              </div>
              <div>
                <p className="text-slate-400">Residential Address</p>
                <p className="font-medium mt-0.5 flex items-start gap-1.5 leading-relaxed">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                  <span>{renderValueOrExample(user.address, EXAMPLES.address)}</span>
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-3">
                <div>
                  <p className="text-slate-400">Gender</p>
                  <p className="font-semibold mt-0.5">
                    {renderValueOrExample(
                      formatGenderLabel(user.gender),
                      EXAMPLES.gender
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Nationality</p>
                  <p className="font-semibold mt-0.5">
                    {renderValueOrExample(user.nationality, EXAMPLES.nationality)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400 flex items-center gap-1">
                    <span>PAN Number</span>
                    <Lock className="w-2.5 h-2.5 text-slate-400" />
                  </p>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5">
                    {user.panNumber || sal?.panMasked || 'Not on file'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400 flex items-center gap-1">
                    <span>Aadhaar Number</span>
                    <Lock className="w-2.5 h-2.5 text-slate-400" />
                  </p>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {user.aadhaarNumber
                      ? `•••• •••• ${user.aadhaarNumber.slice(-4)}`
                      : 'Not on file'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400 flex items-center gap-1">
                    <span>UAN Number</span>
                    <Lock className="w-2.5 h-2.5 text-slate-400" />
                  </p>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {sal?.uanNumber || 'Not assigned'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Blood Group</p>
                  <p className="font-semibold mt-0.5">
                    {renderValueOrExample(user.bloodGroup, EXAMPLES.bloodGroup)}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-slate-400">Emergency Contact</p>
                  <p className="font-semibold mt-0.5">
                    {renderValueOrExample(
                      user.emergencyContactName,
                      EXAMPLES.emergencyContactName
                    )}
                  </p>
                  <p className="text-slate-500 tabular-nums mt-0.5">
                    {renderValueOrExample(
                      user.emergencyContactPhone,
                      EXAMPLES.emergencyContactPhone
                    )}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveSharedDetails} className="space-y-3 text-xs">
              {/* Locked Read-Only Notice */}
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-[11px]">
                <p className="font-semibold text-slate-600 flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-slate-500" />
                  Locked Fields (Cannot Be Edited)
                </p>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Official Email:</span>
                  <span className="font-mono text-slate-700 truncate">{user.email}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Joining Phone:</span>
                  <span className="font-mono text-slate-700">{user.phone}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">PAN / UAN:</span>
                  <span className="font-mono text-slate-700">
                    {user.panNumber || sal?.panMasked || '—'} / {sal?.uanNumber || '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Aadhaar:</span>
                  <span className="font-mono text-slate-700">
                    {user.aadhaarNumber
                      ? `•••• •••• ${user.aadhaarNumber.slice(-4)}`
                      : 'Not on file'}
                  </span>
                </div>
              </div>

              {/* Profile Picture Editor */}
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2">
                <p className="font-medium text-slate-700">Profile Picture</p>
                <div className="flex items-center gap-3">
                  <EmployeeAvatar
                    avatarUrl={draft.avatarUrl}
                    gender={draft.gender || undefined}
                    name={user.fullName}
                    className="w-12 h-12 rounded-full border border-slate-200 shrink-0"
                    emojiTextClass="text-2xl"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                      <Camera className="w-3.5 h-3.5 text-teal-600" />
                      Upload Photo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleAvatarFileChange}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarError(null);
                        setDraft((prev) => ({
                          ...prev,
                          avatarUrl: getGenderEmojiPlaceholder(
                            prev.gender || undefined
                          ),
                        }));
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Use Default Icon
                    </button>
                  </div>
                </div>
                {avatarError && (
                  <p className="text-[11px] text-red-600 font-medium">{avatarError}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Gender
                  </label>
                  <select
                    value={draft.gender}
                    onChange={(e) =>
                      handleGenderChange(e.target.value as Gender | '')
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Example: {EXAMPLES.gender}</option>
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                    <option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Nationality
                  </label>
                  <input
                    type="text"
                    value={draft.nationality}
                    placeholder={`Example: ${EXAMPLES.nationality}`}
                    onChange={(e) =>
                      setDraft({ ...draft, nationality: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Personal Email
                </label>
                <input
                  type="email"
                  value={draft.personalEmail}
                  placeholder={`Example: ${EXAMPLES.personalEmail}`}
                  onChange={(e) =>
                    setDraft({ ...draft, personalEmail: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Office Branch
                </label>
                <select
                  value={draft.officeBranch}
                  onChange={(e) =>
                    setDraft({ ...draft, officeBranch: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {branchOptions.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Residential Address
                </label>
                <textarea
                  rows={2}
                  value={draft.address}
                  placeholder={`Example: ${EXAMPLES.address}`}
                  onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Blood Group
                  </label>
                  <input
                    type="text"
                    value={draft.bloodGroup}
                    placeholder={`Example: ${EXAMPLES.bloodGroup}`}
                    onChange={(e) =>
                      setDraft({ ...draft, bloodGroup: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Emergency Phone
                  </label>
                  <input
                    type="text"
                    value={draft.emergencyContactPhone}
                    placeholder={`Example: ${EXAMPLES.emergencyContactPhone}`}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        emergencyContactPhone: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Emergency Contact Name
                </label>
                <input
                  type="text"
                  value={draft.emergencyContactName}
                  placeholder={`Example: ${EXAMPLES.emergencyContactName}`}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      emergencyContactName: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setEditingShared(false);
                    setAvatarError(null);
                    setDraft({
                      avatarUrl:
                        user.avatarUrl || getGenderEmojiPlaceholder(user.gender),
                      gender: (user.gender || '') as Gender | '',
                      nationality: user.nationality || '',
                      personalEmail: user.personalEmail || '',
                      officeBranch: user.officeBranch || '',
                      address: user.address || '',
                      bloodGroup: user.bloodGroup || '',
                      emergencyContactName: user.emergencyContactName || '',
                      emergencyContactPhone: user.emergencyContactPhone || '',
                    });
                  }}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Details'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Compensation Breakdown, Standard Salary Slip & Income Tax Computation */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-4 sm:p-6 min-w-0">
          <div className="flex flex-col gap-4 pb-5 border-b border-slate-200">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-teal-600 shrink-0" />
                  Salary Slip &amp; Income Tax Computation
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  Visible strictly to you and Company Admin · Transparent FY Tax &amp; Payslip Math
                  {loadingStatement ? ' · Syncing...' : ''}
                </p>
              </div>
            </div>

            {sal && activeStatement && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="month"
                  aria-label="Select payroll month"
                  value={slipMonth}
                  onChange={(e) => setSlipMonth(e.target.value)}
                  className="h-9 w-full px-3 text-xs font-mono border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
                />
                <button
                  type="button"
                  onClick={() =>
                    downloadSalarySlipPdf(user, settings, slipMonth, activeStatement)
                  }
                  className="h-9 w-full px-3.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>Download Salary Slip</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTaxComputationPdf(user, settings, activeStatement)
                  }
                  className="h-9 w-full px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                  <span>Download Tax Sheet</span>
                </button>
              </div>
            )}
          </div>

          {sal && activeStatement ? (
            <div className="mt-5 space-y-5">
              {/* Transparent Summary Banner */}
              <div className="p-4 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-400">
                    Net Salary Payable ({activeStatement.monthLabel})
                  </p>
                  <p className="font-display text-2xl font-bold mt-0.5 tabular-nums">
                    {formatCurrency(netPay, sal.currency)}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                    Gross {formatCurrency(activeStatement.payslip.totalEarningsA, sal.currency)}{' '}
                    − PF {formatCurrency(activeStatement.payslip.totalContributionsB, sal.currency)}{' '}
                    − Taxes &amp; Deductions{' '}
                    {formatCurrency(activeStatement.payslip.totalTaxesAndDeductionsC, sal.currency)}{' '}
                    (Monthly TDS{' '}
                    {formatCurrency(activeStatement.payslip.tds, sal.currency)})
                  </p>
                </div>
                <div className="text-xs text-slate-300 space-y-0.5 sm:text-right">
                  <p>
                    {sal.bankName
                      ? `${sal.bankName}${
                          sal.accountLast4 ? ` · Acct •••• ${sal.accountLast4}` : ''
                        }`
                      : 'Bank details pending'}
                  </p>
                  <p className="font-mono text-slate-400">
                    PAN {user.panNumber || sal.panMasked} · UAN {sal.uanNumber || '—'}
                    {user.aadhaarNumber
                      ? ` · Aadhaar •••• ${user.aadhaarNumber.slice(-4)}`
                      : ''}
                  </p>
                  <p className="text-[11px] text-teal-300 font-medium">
                    {activeStatement.taxComputation.fyLabel} ·{' '}
                    {activeStatement.taxComputation.regime === 'NEW'
                      ? 'New Regime (115BAC)'
                      : 'Old Regime'}{' '}
                    · Annual Net Tax:{' '}
                    {formatCurrency(
                      activeStatement.taxComputation.netTaxPayable19,
                      sal.currency
                    )}
                  </p>
                </div>
              </div>

              {(sal.bankName ||
                sal.accountHolderName ||
                sal.accountLast4 ||
                sal.ifscCode ||
                sal.bankBranch ||
                sal.upiId) && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                    Salary Disbursement Bank Account
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="text-slate-400">Name on Bank Record</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {sal.accountHolderName || user.fullName}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Bank Name</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {sal.bankName || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Account Number</p>
                      <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                        {sal.accountLast4
                          ? `•••• •••• ${sal.accountLast4}`
                          : sal.accountNumber || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">IFSC Code</p>
                      <p className="font-mono font-semibold text-slate-900 mt-0.5">
                        {sal.ifscCode || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Bank Branch</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {sal.bankBranch || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Account Type / UPI</p>
                      <p className="font-semibold text-slate-900 mt-0.5">
                        {sal.accountType || 'SALARY'}
                        {sal.upiId ? ` · ${sal.upiId}` : ''}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Statement View Switcher */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-200 pb-3">
                <div className="grid grid-cols-1 sm:inline-grid sm:grid-cols-2 rounded-lg bg-slate-100 p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => setPayrollView('SLIP')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold text-center whitespace-nowrap transition-colors cursor-pointer ${
                      payrollView === 'SLIP'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Salary Slip
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayrollView('TAX')}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold text-center whitespace-nowrap transition-colors cursor-pointer ${
                      payrollView === 'TAX'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Income Tax ({activeStatement.taxComputation.fyLabel})
                  </button>
                </div>
                <span className="text-xs text-slate-500 whitespace-nowrap">
                  Days Payable:{' '}
                  <strong className="font-mono text-slate-800">
                    {activeStatement.payslip.daysPayable}
                  </strong>{' '}
                  / {activeStatement.payslip.totalWorkingDays}
                </span>
              </div>

              {payrollView === 'SLIP' ? (
                <SalaryDetailsSlipCard statement={activeStatement} />
              ) : (
                <IncomeTaxComputationSheet
                  employeeName={user.fullName}
                  panNumber={user.panNumber || sal.panMasked || '—'}
                  statement={activeStatement}
                />
              )}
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
