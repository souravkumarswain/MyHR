import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  HeartHandshake,
  Laptop,
  LifeBuoy,
  Megaphone,
  Plus,
  Send,
} from 'lucide-react';
import type {
  Announcement,
  AssetCategory,
  CompanyAsset,
  EngagementPoll,
  HelpdeskTicket,
  PrivateEmployee,
  PublicEmployee,
  RecognitionPost,
  TicketCategory,
} from '../types';
import { apiFetch } from '../lib/api';

/* ==================== ENGAGEMENT VIEW ==================== */
interface EngagementViewProps {
  token: string;
  user: PrivateEmployee;
  employees: PublicEmployee[];
}

export const EngagementView: React.FC<EngagementViewProps> = ({
  token,
  user,
  employees,
}) => {
  const canManage = user.role === 'ADMIN' || user.role === 'HR';
  const [kudos, setKudos] = useState<RecognitionPost[]>([]);
  const [polls, setPolls] = useState<EngagementPoll[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const peers = employees.filter((e) => e.id !== user.id && e.status === 'ACTIVE');
  const [toEmployeeId, setToEmployeeId] = useState(peers[0]?.id || user.id);
  const [badge, setBadge] = useState('Execution Excellence');
  const [message, setMessage] = useState('');

  // New Poll (HR/Admin)
  const [pollQ, setPollQ] = useState('');
  const [pollOpts, setPollOpts] = useState('Option A, Option B, Option C');

  const loadEngagement = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        kudos: RecognitionPost[];
        polls: EngagementPoll[];
        announcements: Announcement[];
      }>('/api/engagement', token);
      setKudos(res.kudos);
      setPolls(res.polls);
      setAnnouncements(res.announcements);
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load engagement feed.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadEngagement();
  }, [loadEngagement]);

  const handleSendKudos = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/api/engagement/kudos', token, {
        method: 'POST',
        body: JSON.stringify({
          toEmployeeId: toEmployeeId || peers[0]?.id || user.id,
          badge,
          message,
        }),
      });
      setMessage('');
      setMsg({ type: 'ok', text: 'Appreciation kudos posted to the company wall!' });
      loadEngagement();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not post kudos.',
      });
    }
  };

  const handleVote = async (pollId: string, optionId: string) => {
    setMsg(null);
    try {
      await apiFetch(`/api/engagement/polls/${pollId}/vote`, token, {
        method: 'POST',
        body: JSON.stringify({ optionId }),
      });
      setMsg({ type: 'ok', text: 'Vote recorded.' });
      loadEngagement();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not submit vote.',
      });
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const options = pollOpts
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await apiFetch('/api/engagement/polls', token, {
        method: 'POST',
        body: JSON.stringify({ question: pollQ, options }),
      });
      setPollQ('');
      setMsg({ type: 'ok', text: 'New employee pulse poll launched.' });
      loadEngagement();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not create poll.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Employee Engagement & Recognition
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Celebrate peer achievements, vote in pulse polls, and read company updates.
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Send Kudos + Wall */}
        <div className="lg:col-span-2 space-y-6">
          <form
            onSubmit={handleSendKudos}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-teal-600" />
              Recognize a Colleague
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <select
                value={toEmployeeId}
                onChange={(e) => setToEmployeeId(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {(peers.length > 0 ? peers : employees).map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.department})
                  </option>
                ))}
              </select>
              <select
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="Execution Excellence">Execution Excellence</option>
                <option value="Team Collaborator">Team Collaborator</option>
                <option value="Customer Champion">Customer Champion</option>
                <option value="Problem Solver">Problem Solver</option>
              </select>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write a specific thank-you note..."
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Send Kudos
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-teal-600" />
              Peer Recognition Wall ({kudos.length})
            </h2>
            {loading ? (
              <p className="text-xs text-slate-500">Loading recognition feed...</p>
            ) : kudos.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No kudos shared yet. Appreciate a teammate above!
              </p>
            ) : (
              <div className="space-y-3">
                {kudos.map((k) => (
                  <div
                    key={k.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/70"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900">
                        {k.fromName}{' '}
                        <span className="text-slate-400 font-normal">recognized</span>{' '}
                        <span className="text-teal-700">{k.toName}</span>
                      </p>
                      <span className="px-2 py-0.5 rounded border border-teal-200 bg-teal-50 text-teal-800 text-[11px] font-semibold">
                        {k.badge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 mt-2 leading-relaxed">
                      {k.message}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Pulse Polls & Announcements */}
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-teal-600" />
              Live Pulse Polls
            </h2>
            {polls.length === 0 ? (
              <p className="text-xs text-slate-500">No active polls right now.</p>
            ) : (
              <div className="space-y-5">
                {polls.map((poll) => {
                  const hasVoted = poll.votedEmployeeIds.includes(user.id);
                  const totalVotes = poll.options.reduce((s, o) => s + o.votes, 0);
                  return (
                    <div
                      key={poll.id}
                      className="pb-4 border-b border-slate-100 last:border-0 last:pb-0 space-y-2.5"
                    >
                      <p className="text-xs font-semibold text-slate-900">
                        {poll.question}
                      </p>
                      <div className="space-y-2">
                        {poll.options.map((opt) => {
                          const pct =
                            totalVotes > 0
                              ? Math.round((opt.votes / totalVotes) * 100)
                              : 0;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={hasVoted}
                              onClick={() => handleVote(poll.id, opt.id)}
                              className={`w-full text-left p-2.5 rounded-lg border text-xs transition-colors ${
                                hasVoted
                                  ? 'bg-slate-50 border-slate-200 cursor-default'
                                  : 'bg-white border-slate-200 hover:border-teal-600 cursor-pointer'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-medium text-slate-800">
                                  {opt.label}
                                </span>
                                <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                                  {pct}% ({opt.votes})
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-200 mt-1.5 overflow-hidden">
                                <div
                                  className="h-full bg-teal-600"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {hasVoted ? 'You voted' : 'Click an option to vote'} · {totalVotes}{' '}
                        total votes
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {canManage && (
              <form
                onSubmit={handleCreatePoll}
                className="pt-4 border-t border-slate-200 space-y-2.5"
              >
                <p className="text-xs font-semibold text-slate-800">Launch New Poll</p>
                <input
                  type="text"
                  required
                  value={pollQ}
                  onChange={(e) => setPollQ(e.target.value)}
                  placeholder="Poll question..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  required
                  value={pollOpts}
                  onChange={(e) => setPollOpts(e.target.value)}
                  placeholder="Comma-separated options"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-[#081116] text-white text-xs font-semibold cursor-pointer"
                >
                  Publish Poll
                </button>
              </form>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-teal-600" />
              Company Announcements
            </h2>
            {announcements.slice(0, 4).map((a) => (
              <div
                key={a.id}
                className="pb-3 border-b border-slate-100 last:border-0 last:pb-0 text-xs"
              >
                <p className="text-slate-400 font-mono text-[10px]">
                  {a.category} · {a.authorName}
                </p>
                <p className="font-semibold text-slate-900 mt-0.5">{a.title}</p>
                <p className="text-slate-600 mt-1">{a.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== ASSET MANAGEMENT VIEW ==================== */
interface AssetViewProps {
  token: string;
  user: PrivateEmployee;
  employees: PublicEmployee[];
}

export const AssetView: React.FC<AssetViewProps> = ({ token, user, employees }) => {
  const canManage = user.role === 'ADMIN' || user.role === 'HR';
  const [assets, setAssets] = useState<CompanyAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [assetTag, setAssetTag] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<AssetCategory>('LAPTOP');
  const [serialNumber, setSerialNumber] = useState('');
  const [assignedToId, setAssignedToId] = useState('');

  const loadAssets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ assets: CompanyAsset[] }>('/api/assets', token);
      setAssets(res.assets);
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not load assets.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadAssets();
  }, [loadAssets]);

  const handleAddAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/api/assets', token, {
        method: 'POST',
        body: JSON.stringify({
          assetTag,
          name,
          category,
          serialNumber,
          assignedToId: assignedToId || null,
        }),
      });
      setAssetTag('');
      setName('');
      setSerialNumber('');
      setAssignedToId('');
      setMsg({ type: 'ok', text: 'Company asset registered in inventory.' });
      loadAssets();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not register asset.',
      });
    }
  };

  const handleAssignOrStatus = async (
    assetId: string,
    payload: { assignedToId?: string | null; status?: 'ASSIGNED' | 'AVAILABLE' | 'MAINTENANCE' }
  ) => {
    setMsg(null);
    try {
      await apiFetch(`/api/assets/${assetId}`, token, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setMsg({ type: 'ok', text: 'Asset custody updated.' });
      loadAssets();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Asset update failed.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          IT & Office Asset Management
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Track assigned laptops, monitors, access cards, and available hardware stock.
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

      {canManage && (
        <form
          onSubmit={handleAddAsset}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <Plus className="w-4 h-4 text-teal-600" />
            Register New Company Asset
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <input
              type="text"
              required
              value={assetTag}
              onChange={(e) => setAssetTag(e.target.value)}
              placeholder="Tag (MYHR-LPT-040)"
              className="px-3 py-2 font-mono border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Device Name / Model"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as AssetCategory)}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="LAPTOP">Laptop</option>
              <option value="MONITOR">Monitor</option>
              <option value="MOBILE">Mobile Device</option>
              <option value="ACCESS_CARD">Access Card</option>
              <option value="OTHER">Other Hardware</option>
            </select>
            <input
              type="text"
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
              placeholder="Serial Number"
              className="px-3 py-2 font-mono border border-slate-300 rounded-lg"
            />
            <select
              value={assignedToId}
              onChange={(e) => setAssignedToId(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Keep Available in Pool</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  Assign: {e.fullName}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#081116] hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            Add to Inventory
          </button>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <Laptop className="w-4 h-4 text-teal-600" />
            Asset Registry ({assets.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 font-semibold">Asset Tag</th>
                <th className="py-3 px-4 font-semibold">Equipment & Serial</th>
                <th className="py-3 px-4 font-semibold">Category</th>
                <th className="py-3 px-4 font-semibold">Custodian</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                {canManage && (
                  <th className="py-3 px-4 font-semibold text-right">Manage</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Loading assets...
                  </td>
                </tr>
              ) : assets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No hardware assets registered yet.
                  </td>
                </tr>
              ) : (
                assets.map((ast) => (
                  <tr key={ast.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                      {ast.assetTag}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{ast.name}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        S/N: {ast.serialNumber}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                      {ast.category}
                    </td>
                    <td className="py-3 px-4 text-slate-800">
                      {ast.assignedToName ? (
                        <div>
                          <p className="font-medium">{ast.assignedToName}</p>
                          <p className="text-[11px] font-mono text-slate-400">
                            Since {ast.assignedDate}
                          </p>
                        </div>
                      ) : (
                        <span className="text-slate-400">Unassigned</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${
                          ast.status === 'ASSIGNED'
                            ? 'bg-teal-50 text-teal-800 border-teal-200'
                            : ast.status === 'AVAILABLE'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {ast.status}
                      </span>
                    </td>
                    {canManage && (
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <select
                            value={ast.assignedToId || ''}
                            onChange={(e) => {
                              const empId = e.target.value;
                              if (empId) {
                                handleAssignOrStatus(ast.id, {
                                  assignedToId: empId,
                                  status: 'ASSIGNED',
                                });
                              } else {
                                handleAssignOrStatus(ast.id, {
                                  assignedToId: null,
                                  status: 'AVAILABLE',
                                });
                              }
                            }}
                            className="px-2 py-1 border border-slate-300 rounded bg-white text-[11px]"
                          >
                            <option value="">Return to Pool</option>
                            {employees.map((e) => (
                              <option key={e.id} value={e.id}>
                                {e.fullName}
                              </option>
                            ))}
                          </select>
                          {ast.status !== 'MAINTENANCE' && (
                            <button
                              type="button"
                              onClick={() =>
                                handleAssignOrStatus(ast.id, { status: 'MAINTENANCE' })
                              }
                              className="px-2 py-1 rounded border border-slate-300 text-[11px] text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              Service
                            </button>
                          )}
                        </div>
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
  );
};

/* ==================== HELPDESK VIEW ==================== */
interface HelpdeskViewProps {
  token: string;
  user: PrivateEmployee;
  onRefresh?: () => void;
}

export const HelpdeskView: React.FC<HelpdeskViewProps> = ({
  token,
  user,
  onRefresh,
}) => {
  const canManage = user.role === 'ADMIN' || user.role === 'HR';
  const [tickets, setTickets] = useState<HelpdeskTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [category, setCategory] = useState<TicketCategory>('IT_SUPPORT');
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');

  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ tickets: HelpdeskTicket[] }>('/api/helpdesk', token);
      setTickets(res.tickets);
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to load tickets.',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const handleRaiseTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/api/helpdesk', token, {
        method: 'POST',
        body: JSON.stringify({ category, priority, subject, description }),
      });
      setSubject('');
      setDescription('');
      setMsg({ type: 'ok', text: 'Support ticket created and routed to desk.' });
      loadTickets();
      onRefresh?.();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not create ticket.',
      });
    }
  };

  const handleUpdateTicket = async (
    ticketId: string,
    status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED'
  ) => {
    setMsg(null);
    try {
      await apiFetch(`/api/helpdesk/${ticketId}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          resolutionNote: noteDrafts[ticketId],
        }),
      });
      setMsg({ type: 'ok', text: `Ticket marked ${status.replace('_', ' ')}.` });
      loadTickets();
      onRefresh?.();
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update ticket.',
      });
    }
  };

  return (
    <div className="space-y-6 min-w-0">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          Internal HR & IT Helpdesk
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Raise support tickets for IT equipment, payroll questions, HR policies, or facilities.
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleRaiseTicket}
          className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4 h-fit min-w-0"
        >
          <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <LifeBuoy className="w-4 h-4 text-teal-600" />
            Raise Support Ticket
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="IT_SUPPORT">IT Support</option>
                <option value="PAYROLL">Payroll & Tax</option>
                <option value="HR_POLICY">HR Policy</option>
                <option value="FACILITIES">Facilities</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH')
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Subject
            </label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of the issue"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Description
            </label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide details so the desk can resolve quickly..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
          >
            Submit Ticket
          </button>
        </form>

        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4 min-w-0">
          <h2 className="font-display text-base font-semibold text-slate-900">
            {canManage ? 'Company Helpdesk Queue' : 'My Support Tickets'} ({tickets.length})
          </h2>
          {loading ? (
            <p className="text-xs text-slate-500">Loading tickets...</p>
          ) : tickets.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              No helpdesk tickets submitted yet.
            </p>
          ) : (
            <div className="space-y-3">
              {tickets.map((t) => (
                <div
                  key={t.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-slate-900">
                        {t.ticketCode}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600">
                        {t.category.replace('_', ' ')}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span
                        className={`font-semibold ${
                          t.priority === 'HIGH'
                            ? 'text-red-700'
                            : t.priority === 'MEDIUM'
                            ? 'text-amber-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {t.priority}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                        t.status === 'RESOLVED'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : t.status === 'IN_PROGRESS'
                          ? 'bg-sky-50 text-sky-800 border-sky-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {t.status.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 break-words">{t.subject}</h3>
                    <p className="text-xs text-slate-600 mt-1 break-words">{t.description}</p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Raised by {t.employeeName} ({t.employeeCode}) · Desk: {t.assignedTo}
                    </p>
                  </div>

                  {t.resolutionNote && (
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700">
                      <span className="font-semibold text-slate-900">Resolution: </span>
                      {t.resolutionNote}
                    </div>
                  )}

                  {canManage && (
                    <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={noteDrafts[t.id] ?? t.resolutionNote}
                        onChange={(e) =>
                          setNoteDrafts({ ...noteDrafts, [t.id]: e.target.value })
                        }
                        placeholder="Add resolution note..."
                        className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleUpdateTicket(t.id, 'IN_PROGRESS')}
                          className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800 cursor-pointer"
                        >
                          In Progress
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateTicket(t.id, 'RESOLVED')}
                          className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
