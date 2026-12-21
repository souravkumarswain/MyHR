import React, { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  Check,
  Plus,
  Receipt,
  Star,
  Target,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  Candidate,
  CandidateStage,
  Department,
  ExpenseCategory,
  ExpenseClaim,
  JobOpening,
  PerformanceGoal,
  PrivateEmployee,
  PublicEmployee,
} from '../types';
import { apiFetch, formatCurrency } from '../lib/api';

/* ==================== RECRUITMENT VIEW ==================== */
interface RecruitmentViewProps {
  token: string;
  user: PrivateEmployee;
  departments: Department[];
  onRefresh?: () => void;
}

const STAGES: CandidateStage[] = [
  'APPLIED',
  'SCREENING',
  'INTERVIEW',
  'OFFER',
  'HIRED',
  'REJECTED',
];

const STAGE_STYLE: Record<CandidateStage, string> = {
  APPLIED: 'bg-slate-100 text-slate-700 border-slate-200',
  SCREENING: 'bg-sky-50 text-sky-800 border-sky-200',
  INTERVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
  OFFER: 'bg-teal-50 text-teal-800 border-teal-200',
  HIRED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-700 border-red-200',
};

export const RecruitmentView: React.FC<RecruitmentViewProps> = ({
  token,
  user,
  departments,
  onRefresh,
}) => {
  const canManage = user.role === 'ADMIN' || user.role === 'HR';
  const [jobs, setJobs] = useState<JobOpening[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [stageFilter, setStageFilter] = useState<'ALL' | CandidateStage>('ALL');

  // New Job Form
  const [showJobForm, setShowJobForm] = useState(false);
  const [jobTitle, setJobTitle] = useState('');
  const [jobDept, setJobDept] = useState(departments[0]?.name || 'Engineering');
  const [jobLoc, setJobLoc] = useState('');
  const [jobType, setJobType] = useState<'FULL_TIME' | 'CONTRACT' | 'INTERN'>('FULL_TIME');
  const [jobOpenings, setJobOpenings] = useState(1);

  // New Candidate Form
  const [showCandForm, setShowCandForm] = useState(false);
  const [candJobId, setCandJobId] = useState('');
  const [candName, setCandName] = useState('');
  const [candEmail, setCandEmail] = useState('');
  const [candExp, setCandExp] = useState(3);
  const [candNotes, setCandNotes] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ jobs: JobOpening[]; candidates: Candidate[] }>(
        '/api/recruitment',
        token
      );
      setJobs(res.jobs);
      setCandidates(res.candidates);
      if (!candJobId && res.jobs.length > 0) {
        setCandJobId(res.jobs[0].id);
      }
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load recruitment data.',
      });
    } finally {
      setLoading(false);
    }
  }, [token, candJobId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/api/recruitment/jobs', token, {
        method: 'POST',
        body: JSON.stringify({
          title: jobTitle,
          department: jobDept,
          location: jobLoc,
          employmentType: jobType,
          openings: jobOpenings,
        }),
      });
      setJobTitle('');
      setJobLoc('');
      setShowJobForm(false);
      setMsg({ type: 'ok', text: 'New job requisition published.' });
      loadData();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not publish role.',
      });
    }
  };

  const handleToggleJob = async (job: JobOpening) => {
    setMsg(null);
    try {
      await apiFetch(`/api/recruitment/jobs/${job.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status: job.status === 'OPEN' ? 'CLOSED' : 'OPEN' }),
      });
      loadData();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update job.',
      });
    }
  };

  const handleAddCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/api/recruitment/candidates', token, {
        method: 'POST',
        body: JSON.stringify({
          jobId: candJobId || jobs[0]?.id,
          fullName: candName,
          email: candEmail,
          experienceYears: candExp,
          notes: candNotes,
        }),
      });
      setCandName('');
      setCandEmail('');
      setCandNotes('');
      setShowCandForm(false);
      setMsg({ type: 'ok', text: 'Candidate added to hiring pipeline.' });
      loadData();
      onRefresh?.();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not add candidate.',
      });
    }
  };

  const handleStageChange = async (id: string, stage: CandidateStage) => {
    setMsg(null);
    try {
      await apiFetch(`/api/recruitment/candidates/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ stage }),
      });
      setMsg({ type: 'ok', text: `Candidate moved to ${stage}.` });
      loadData();
      onRefresh?.();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Stage update failed.',
      });
    }
  };

  const filteredCandidates =
    stageFilter === 'ALL'
      ? candidates
      : candidates.filter((c) => c.stage === stageFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Recruitment & Hiring Pipeline
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Open job requisitions, interview stages, and active candidate funnel.
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowJobForm((v) => !v)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Requisition
            </button>
            <button
              type="button"
              onClick={() => setShowCandForm((v) => !v)}
              disabled={jobs.length === 0}
              className="px-3.5 py-2 rounded-lg bg-[#081116] hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add Candidate
            </button>
          </div>
        )}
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

      {showJobForm && canManage && (
        <form
          onSubmit={handleCreateJob}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Publish Open Job Requisition
            </h2>
            <button
              type="button"
              onClick={() => setShowJobForm(false)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <input
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Role Title (e.g. Backend Engineer)"
              required
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <select
              value={jobDept}
              onChange={(e) => setJobDept(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={jobLoc}
              onChange={(e) => setJobLoc(e.target.value)}
              placeholder="Location (e.g. HQ Hybrid)"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <div className="flex gap-2">
              <select
                value={jobType}
                onChange={(e) =>
                  setJobType(e.target.value as 'FULL_TIME' | 'CONTRACT' | 'INTERN')
                }
                className="flex-1 px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="FULL_TIME">Full-Time</option>
                <option value="CONTRACT">Contract</option>
                <option value="INTERN">Intern</option>
              </select>
              <input
                type="number"
                min={1}
                max={25}
                value={jobOpenings}
                onChange={(e) => setJobOpenings(Number(e.target.value))}
                className="w-16 px-2.5 py-2 font-mono border border-slate-300 rounded-lg"
                title="Number of openings"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
          >
            Publish Role
          </button>
        </form>
      )}

      {showCandForm && canManage && (
        <form
          onSubmit={handleAddCandidate}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Log Candidate in Pipeline
            </h2>
            <button
              type="button"
              onClick={() => setShowCandForm(false)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <select
              value={candJobId || jobs[0]?.id || ''}
              onChange={(e) => setCandJobId(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={candName}
              onChange={(e) => setCandName(e.target.value)}
              placeholder="Candidate Full Name"
              required
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="email"
              value={candEmail}
              onChange={(e) => setCandEmail(e.target.value)}
              placeholder="Candidate Email"
              required
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              min={0}
              max={40}
              value={candExp}
              onChange={(e) => setCandExp(Number(e.target.value))}
              placeholder="Years exp"
              className="px-3 py-2 font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <input
            type="text"
            value={candNotes}
            onChange={(e) => setCandNotes(e.target.value)}
            placeholder="Screening summary / interviewer notes..."
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#081116] hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            Add Candidate
          </button>
        </form>
      )}

      {/* Open Job Requisitions */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2 mb-4">
          <Briefcase className="w-4 h-4 text-teal-600" />
          Job Requisitions ({jobs.length})
        </h2>
        {loading ? (
          <p className="text-xs text-slate-500">Loading requisitions...</p>
        ) : jobs.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">
            No open job requisitions posted yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {jobs.map((job) => (
              <div
                key={job.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-slate-500">
                      {job.department}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                        job.status === 'OPEN'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {job.status}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 mt-1.5">
                    {job.title}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {job.location} · {job.employmentType.replace('_', ' ')}
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {job.openings} {job.openings === 1 ? 'opening' : 'openings'}
                  </span>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => handleToggleJob(job)}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                    >
                      {job.status === 'OPEN' ? 'Close Role' : 'Reopen'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Candidate Pipeline */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Candidate Pipeline ({filteredCandidates.length})
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', ...STAGES] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStageFilter(st)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer ${
                  stageFilter === st
                    ? 'bg-[#081116] text-white border-[#081116]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 font-semibold">Candidate</th>
                <th className="py-3 px-4 font-semibold">Target Role</th>
                <th className="py-3 px-4 font-semibold">Experience</th>
                <th className="py-3 px-4 font-semibold">Notes</th>
                <th className="py-3 px-4 font-semibold">Stage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCandidates.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No candidates match this pipeline stage.
                  </td>
                </tr>
              ) : (
                filteredCandidates.map((cand) => (
                  <tr key={cand.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{cand.fullName}</p>
                      <p className="text-[11px] text-slate-500">{cand.email}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-800">{cand.jobTitle}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                      {cand.experienceYears} yrs
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-xs">
                      {cand.notes || '—'}
                    </td>
                    <td className="py-3 px-4">
                      {canManage ? (
                        <select
                          value={cand.stage}
                          onChange={(e) =>
                            handleStageChange(cand.id, e.target.value as CandidateStage)
                          }
                          className={`px-2 py-1 rounded border text-[11px] font-semibold bg-white ${
                            STAGE_STYLE[cand.stage]
                          }`}
                        >
                          {STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${
                            STAGE_STYLE[cand.stage]
                          }`}
                        >
                          {cand.stage}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ==================== EXPENSE MANAGEMENT VIEW ==================== */
interface ExpenseViewProps {
  token: string;
  user: PrivateEmployee;
}

export const ExpenseView: React.FC<ExpenseViewProps> = ({ token, user }) => {
  const canReview = user.role === 'ADMIN' || user.role === 'HR';
  const [expenses, setExpenses] = useState<ExpenseClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [category, setCategory] = useState<ExpenseCategory>('TRAVEL');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [notes, setNotes] = useState('');

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ expenses: ExpenseClaim[] }>('/api/expenses', token);
      setExpenses(res.expenses);
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not load expense claims.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/api/expenses', token, {
        method: 'POST',
        body: JSON.stringify({
          category,
          title,
          amount: Number(amount),
          expenseDate,
          notes,
        }),
      });
      setTitle('');
      setAmount('');
      setNotes('');
      setMsg({ type: 'ok', text: 'Expense reimbursement claim submitted.' });
      loadExpenses();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Submission failed.',
      });
    }
  };

  const handleDecision = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    setMsg(null);
    try {
      await apiFetch(`/api/expenses/${id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setMsg({ type: 'ok', text: `Expense claim ${status.toLowerCase()}.` });
      loadExpenses();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Decision failed.',
      });
    }
  };

  const approvedTotal = expenses
    .filter((e) => e.status === 'APPROVED')
    .reduce((sum, e) => sum + e.amount, 0);
  const pendingTotal = expenses
    .filter((e) => e.status === 'PENDING')
    .reduce((sum, e) => sum + e.amount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Expense Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Submit travel, meal, software, and workstation reimbursement claims.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs tabular-nums">
          <div className="px-3.5 py-2 rounded-lg bg-white border border-slate-200">
            <span className="text-slate-500">Approved: </span>
            <span className="font-mono font-bold text-emerald-700">
              {formatCurrency(approvedTotal)}
            </span>
          </div>
          <div className="px-3.5 py-2 rounded-lg bg-white border border-slate-200">
            <span className="text-slate-500">Pending: </span>
            <span className="font-mono font-bold text-amber-700">
              {formatCurrency(pendingTotal)}
            </span>
          </div>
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 h-fit"
        >
          <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <Receipt className="w-4 h-4 text-teal-600" />
            Submit Expense Claim
          </h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="TRAVEL">Travel & Transit</option>
              <option value="MEALS">Client / Team Meals</option>
              <option value="SOFTWARE">Software & Subscriptions</option>
              <option value="EQUIPMENT">Workstation Equipment</option>
              <option value="OTHER">Other Business Expense</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Expense Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Client Visit Flight / Cab"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Amount ({user.salary?.currency || 'INR'})
              </label>
              <input
                type="number"
                required
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="2500"
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Expense Date
              </label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Details / Bill Reference
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Invoice number or business purpose..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-lg bg-[#081116] hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            Submit Claim
          </button>
        </form>

        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900">
              {canReview ? 'Company Expense Claims' : 'My Expense Claims'} ({expenses.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 font-semibold">Claim & Employee</th>
                  <th className="py-3 px-4 font-semibold">Category</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  {canReview && (
                    <th className="py-3 px-4 font-semibold text-right">Review</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Loading claims...
                    </td>
                  </tr>
                ) : expenses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No expense claims filed yet.
                    </td>
                  </tr>
                ) : (
                  expenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{exp.title}</p>
                        <p className="text-[11px] text-slate-500">
                          {exp.employeeName} ({exp.employeeCode}) · {exp.expenseDate}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                        {exp.category}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-right text-slate-900 tabular-nums">
                        {formatCurrency(exp.amount, exp.currency)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${
                            exp.status === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : exp.status === 'REJECTED'
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {exp.status}
                        </span>
                      </td>
                      {canReview && (
                        <td className="py-3 px-4 text-right">
                          {exp.status === 'PENDING' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDecision(exp.id, 'APPROVED')}
                                className="p-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                title="Approve"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDecision(exp.id, 'REJECTED')}
                                className="p-1.5 rounded border border-red-300 text-red-700 hover:bg-red-50 cursor-pointer"
                                title="Reject"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              {exp.reviewedBy || 'Reviewed'}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== PERFORMANCE MANAGEMENT VIEW ==================== */
interface PerformanceViewProps {
  token: string;
  user: PrivateEmployee;
  employees: PublicEmployee[];
}

export const PerformanceView: React.FC<PerformanceViewProps> = ({
  token,
  user,
  employees,
}) => {
  const canReview = user.role === 'ADMIN' || user.role === 'HR';
  const [goals, setGoals] = useState<PerformanceGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [title, setTitle] = useState('');
  const [cycle, setCycle] = useState(`Q4 ${new Date().getFullYear()}`);
  const [assigneeId, setAssigneeId] = useState(user.id);

  // Manager review modal
  const [reviewGoal, setReviewGoal] = useState<PerformanceGoal | null>(null);
  const [rating, setRating] = useState<number>(5);
  const [feedback, setFeedback] = useState('');

  const loadGoals = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ goals: PerformanceGoal[] }>('/api/performance', token);
      setGoals(res.goals);
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load goals.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadGoals();
  }, [loadGoals]);

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/api/performance', token, {
        method: 'POST',
        body: JSON.stringify({
          employeeId: canReview ? assigneeId : user.id,
          title,
          cycle,
        }),
      });
      setTitle('');
      setMsg({ type: 'ok', text: 'OKR / Performance goal added.' });
      loadGoals();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not create goal.',
      });
    }
  };

  const handleProgressBump = async (goal: PerformanceGoal, nextProgress: number) => {
    setMsg(null);
    try {
      await apiFetch(`/api/performance/${goal.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          progress: nextProgress,
          status: nextProgress === 100 ? 'COMPLETED' : 'ON_TRACK',
        }),
      });
      loadGoals();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Update failed.',
      });
    }
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewGoal) return;
    setMsg(null);
    try {
      await apiFetch(`/api/performance/${reviewGoal.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          rating,
          managerFeedback: feedback,
        }),
      });
      setReviewGoal(null);
      setMsg({ type: 'ok', text: 'Appraisal rating & feedback saved.' });
      loadGoals();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save review.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Performance Management & OKRs
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Track quarterly goals, milestone progress, and manager appraisal feedback.
        </p>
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

      <form
        onSubmit={handleAddGoal}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
          <Target className="w-4 h-4 text-teal-600" />
          Set New Quarterly Goal / OKR
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Objective (e.g. Ship v2 onboarding checklist with <2m completion)"
            className="sm:col-span-6 px-3 py-2 border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            required
            value={cycle}
            onChange={(e) => setCycle(e.target.value)}
            placeholder="Cycle (Q4 2026)"
            className="sm:col-span-2 px-3 py-2 font-mono border border-slate-300 rounded-lg"
          />
          {canReview && (
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName}
                </option>
              ))}
            </select>
          )}
          <button
            type="submit"
            className={`${
              canReview ? 'sm:col-span-2' : 'sm:col-span-4'
            } px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer whitespace-nowrap`}
          >
            Add Goal
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {loading ? (
          <p className="text-xs text-slate-500">Loading performance goals...</p>
        ) : goals.length === 0 ? (
          <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            No performance goals set yet. Create your first quarterly objective above.
          </div>
        ) : (
          goals.map((g) => (
            <div
              key={g.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-500">
                    {g.cycle} · {g.employeeName}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                      g.status === 'COMPLETED'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : g.status === 'AT_RISK'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-sky-50 text-sky-800 border-sky-200'
                    }`}
                  >
                    {g.status.replace('_', ' ')}
                  </span>
                </div>
                <h3 className="font-display text-sm font-bold text-slate-900 mt-2">
                  {g.title}
                </h3>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-500">Completion Progress</span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {g.progress}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-teal-600 transition-all"
                      style={{ width: `${g.progress}%` }}
                    />
                  </div>
                  {(g.employeeId === user.id || canReview) && (
                    <div className="flex items-center gap-1.5 mt-2.5">
                      {[25, 50, 75, 100].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => handleProgressBump(g, val)}
                          className={`px-2 py-1 rounded text-[11px] font-mono border cursor-pointer ${
                            g.progress === val
                              ? 'bg-[#081116] text-white border-[#081116]'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {val}%
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-start justify-between gap-3 text-xs">
                <div>
                  {g.rating ? (
                    <p className="font-semibold text-amber-700 flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                      Rated {g.rating} / 5
                    </p>
                  ) : (
                    <p className="text-slate-400">Pending manager rating</p>
                  )}
                  {g.managerFeedback && (
                    <p className="text-slate-600 mt-1">{g.managerFeedback}</p>
                  )}
                </div>
                {canReview && (
                  <button
                    type="button"
                    onClick={() => {
                      setReviewGoal(g);
                      setRating(g.rating || 5);
                      setFeedback(g.managerFeedback || '');
                    }}
                    className="px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Rate & Review
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {reviewGoal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveReview}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Appraisal Review · {reviewGoal.employeeName}
              </h3>
              <button
                type="button"
                onClick={() => setReviewGoal(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">{reviewGoal.title}</p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Performance Rating (1 to 5)
              </label>
              <select
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value={5}>5 — Exceptional Impact</option>
                <option value={4}>4 — Exceeds Expectations</option>
                <option value={3}>3 — Meets Expectations</option>
                <option value={2}>2 — Needs Improvement</option>
                <option value={1}>1 — Unsatisfactory</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Manager Feedback
              </label>
              <textarea
                rows={3}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Document achievements and growth notes..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewGoal(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#081116] text-white text-xs font-semibold cursor-pointer"
              >
                Save Review
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
