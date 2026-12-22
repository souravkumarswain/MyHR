import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Briefcase,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileSpreadsheet,
  HeartHandshake,
  Inbox,
  Laptop,
  LifeBuoy,
  Lock,
  MapPin,
  Pause,
  Play,
  Receipt,
  ShieldCheck,
  Sparkles,
  Target,
  UserCheck,
  Users,
} from 'lucide-react';
import type { CompanySummary } from '../types';
import { BrandLogo } from './BrandLogo';

interface LandingPageProps {
  companies: CompanySummary[];
  onOpenLogin: (companyCode?: string) => void;
  onOpenRegister: () => void;
}

const MODULES = [
  {
    id: 'core',
    index: '01',
    shortLabel: 'Core HR',
    title: 'Core HR & Employee Records',
    icon: UserCheck,
    summary:
      'Maintain a single source of truth for employee profiles, work emails, emergency contacts, joining history, and Admin-controlled login credentials.',
    outcome: 'Eliminates scattered spreadsheets with strict Admin-only profile and password governance.',
    points: [
      'Centralized employee records with role-based visibility',
      'Admin-controlled onboarding, profile edits, and password resets',
      'Company-isolated workspaces for every registered organization',
    ],
    previewHeader: 'Core HR · Identity & Access Governance',
    previewRows: [
      { label: 'Employee IDs', meta: 'Unique code per workspace', stat: 'Active' },
      { label: 'Admin Control', meta: 'Edit profiles & passwords', stat: 'Enforced' },
      { label: 'Salary Shield', meta: 'Hidden from peer views', stat: 'Protected' },
    ],
  },
  {
    id: 'recruitment',
    index: '02',
    shortLabel: 'Recruitment',
    title: 'Recruitment & Hiring Pipeline',
    icon: Briefcase,
    summary:
      'Publish open requisitions by department, log applicants, and advance candidates smoothly from screening through interview, offer, and hire.',
    outcome: 'Keeps hiring managers and People Ops aligned on every open role.',
    points: [
      'Open role requisitions linked to departments and office branches',
      '5-stage candidate pipeline: Applied, Screening, Interview, Offer, Hired',
      'Structured interviewer notes and hiring velocity tracking',
    ],
    previewHeader: 'Recruitment · Active Hiring Funnel',
    previewRows: [
      { label: 'Open Roles', meta: 'Engineering & Design', stat: '3 Active' },
      { label: 'Interview Stage', meta: 'Technical & portfolio', stat: 'Tracked' },
      { label: 'Offer Pipeline', meta: 'Ready for onboarding', stat: '1 Pending' },
    ],
  },
  {
    id: 'workforce',
    index: '03',
    shortLabel: 'Workforce',
    title: 'Workforce Management & Structure',
    icon: Users,
    summary:
      'Organize departments, office branches, reporting lines, and annual holiday calendars across onsite, hybrid, and remote staff.',
    outcome: 'Gives every employee clarity on reporting structure and branch facilities.',
    points: [
      'Interactive reporting hierarchy and department floor zones',
      'Multi-branch office locations with seat capacity and facilities',
      'Public colleague directory without exposing private pay details',
    ],
    previewHeader: 'Workforce · Organization & Branches',
    previewRows: [
      { label: 'Departments', meta: 'Ops, Eng, Design & HR', stat: 'Mapped' },
      { label: 'Reporting Tree', meta: 'Manager-to-team links', stat: 'Live' },
      { label: 'Branch Network', meta: 'HQ & Remote Hubs', stat: 'Configured' },
    ],
  },
  {
    id: 'attendance',
    index: '04',
    shortLabel: 'Attendance',
    title: 'Time Office, GPS Fence & Excel',
    icon: CalendarCheck,
    summary:
      'Verify check-ins inside a 20–150m office circle, disable GPS fencing for approved WFH staff, manage leaves, and export Red/Yellow Excel sheets.',
    outcome: 'Prevents off-site proxy punches and cuts month-end HR reconciliation to seconds.',
    points: [
      'Configurable 20m–150m GPS premises boundary per company HQ',
      'Self-service leave applications and WFH requests with HR approvals',
      'Downloadable `.xlsx` sheet highlighting Absent (Red) and Late Login (Yellow)',
    ],
    previewHeader: 'Time Office · Attendance & Export Rules',
    previewRows: [
      { label: 'Office Circle', meta: 'Haversine GPS check', stat: '25m Radius' },
      { label: 'Late Login (L)', meta: 'Past cutoff time', stat: 'Yellow Cell' },
      { label: 'Absent (A)', meta: 'No punch or leave', stat: 'Red Cell' },
    ],
  },
  {
    id: 'payroll',
    index: '05',
    shortLabel: 'Payroll Management',
    title: 'Payroll Management & PDF Slips',
    icon: CreditCard,
    summary:
      'Structure monthly earnings, statutory deductions, and masked tax records while letting employees download formatted PDF salary slips anytime.',
    outcome: 'Automates payslip distribution while keeping compensation confidential.',
    points: [
      'Basic, HRA, allowances, PF, Professional Tax, and TDS breakdown',
      'Instant client-side PDF payslip download by pay period',
      'Strictly visible to employee self-view and company Admin only',
    ],
    previewHeader: 'Payroll · Compensation & Payslip Security',
    previewRows: [
      { label: 'Peer Directory', meta: 'Salary visibility', stat: 'Blocked' },
      { label: 'Self & Admin', meta: 'Full statutory breakdown', stat: 'Authorized' },
      { label: 'PDF Salary Slip', meta: 'One-click statement', stat: 'Ready' },
    ],
  },
  {
    id: 'expense',
    index: '06',
    shortLabel: 'Expense',
    title: 'Expense Management & Claims',
    icon: Receipt,
    summary:
      'Allow employees to file travel, meals, software, and equipment reimbursements with instant HR and Admin approval tracking.',
    outcome: 'Replaces email receipt threads with auditable reimbursement queues.',
    points: [
      'Categorized claims for Travel, Meals, Software, and Equipment',
      'Real-time claim status: Pending, Approved, or Rejected',
      'One-click HR/Admin approval with monthly spend totals',
    ],
    previewHeader: 'Expense · Reimbursement Queue',
    previewRows: [
      { label: 'Travel & Transit', meta: 'Client site visits', stat: 'Tracked' },
      { label: 'Workstation Gear', meta: 'Remote equipment', stat: 'Pending' },
      { label: 'Approval SLA', meta: 'HR / Admin review', stat: 'Instant' },
    ],
  },
  {
    id: 'performance',
    index: '07',
    shortLabel: 'Performance',
    title: 'Performance Management & OKRs',
    icon: Target,
    summary:
      'Set quarterly objectives, update completion percentages continuously, and capture structured manager ratings and appraisal feedback.',
    outcome: 'Turns annual reviews into transparent, continuous goal alignment.',
    points: [
      'Quarterly OKR and KPI tracking with live progress percentages',
      'Health indicators for On Track, At Risk, and Completed goals',
      'Manager 1–5 star ratings and documented review feedback',
    ],
    previewHeader: 'Performance · Quarterly OKR Cycle',
    previewRows: [
      { label: 'Goal Progress', meta: 'Self-updated milestones', stat: '0–100%' },
      { label: 'Review Rating', meta: 'Manager 5-point scale', stat: 'Verified' },
      { label: 'Status Health', meta: 'On Track / At Risk', stat: 'Live' },
    ],
  },
  {
    id: 'engagement',
    index: '08',
    shortLabel: 'Engagement',
    title: 'Employee Engagement & Kudos',
    icon: HeartHandshake,
    summary:
      'Strengthen workplace culture with peer-to-peer kudos recognition, company announcements, and interactive team pulse polls.',
    outcome: 'Keeps hybrid and distributed employees connected and heard.',
    points: [
      'Peer recognition wall with achievement badges and messages',
      'Live single-vote employee polls with instant result bars',
      'Official company announcements surfaced across the portal',
    ],
    previewHeader: 'Engagement · Culture & Pulse',
    previewRows: [
      { label: 'Peer Kudos', meta: 'Cross-team appreciation', stat: 'Live Feed' },
      { label: 'Pulse Polls', meta: 'One vote per employee', stat: 'Interactive' },
      { label: 'Announcements', meta: 'Policy & event updates', stat: 'Pinned' },
    ],
  },
  {
    id: 'asset',
    index: '09',
    shortLabel: 'Asset',
    title: 'IT & Office Asset Management',
    icon: Laptop,
    summary:
      'Track company laptops, monitors, mobile devices, and NFC access cards from spare inventory through employee assignment and maintenance.',
    outcome: 'Prevents unreturned hardware and keeps IT custody records clean.',
    points: [
      'Asset tags and serial numbers for laptops, monitors, and cards',
      'Instant assignment, return-to-pool, and maintenance status toggles',
      'Employees see their assigned hardware in one clear inventory view',
    ],
    previewHeader: 'Asset Inventory · Custody Status',
    previewRows: [
      { label: 'Assigned Gear', meta: 'Linked to Employee ID', stat: 'Audited' },
      { label: 'Available Pool', meta: 'Ready for new hires', stat: 'In Stock' },
      { label: 'Maintenance', meta: 'Service & repair log', stat: 'Tracked' },
    ],
  },
  {
    id: 'helpdesk',
    index: '10',
    shortLabel: 'Helpdesk',
    title: 'Internal HR & IT Helpdesk',
    icon: LifeBuoy,
    summary:
      'Give employees a structured ticketing desk for IT support, payroll queries, HR policies, and office facility requests with resolution notes.',
    outcome: 'Ensures every employee request gets routed, tracked, and resolved.',
    points: [
      'Category routing across IT Support, Payroll, HR Policy, and Facilities',
      'Priority levels (Low, Medium, High) with clear ticket IDs',
      'Transparent status updates from Open to In Progress to Resolved',
    ],
    previewHeader: 'Helpdesk · Internal Ticket SLA',
    previewRows: [
      { label: 'IT & VPN', meta: 'Access & software', stat: 'Routed' },
      { label: 'Payroll Queries', meta: 'Tax & payslip desk', stat: 'Tracked' },
      { label: 'Resolution Log', meta: 'Verified closure notes', stat: 'Audited' },
    ],
  },
] as const;

export const LandingPage: React.FC<LandingPageProps> = ({
  companies,
  onOpenLogin,
  onOpenRegister,
}) => {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [direction, setDirection] = useState<number>(1);
  const [isAutoPlaying, setIsAutoPlaying] = useState<boolean>(true);
  const [isHoveringCarousel, setIsHoveringCarousel] = useState<boolean>(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const activeModule = MODULES[activeIndex] || MODULES[0];

  const selectModuleAt = (nextIdx: number, pauseAuto = false) => {
    const wrapped = (nextIdx + MODULES.length) % MODULES.length;
    setDirection(nextIdx >= activeIndex ? 1 : -1);
    setActiveIndex(wrapped);
    if (pauseAuto) setIsAutoPlaying(false);
  };

  useEffect(() => {
    if (!isAutoPlaying || isHoveringCarousel) return;
    const timer = window.setInterval(() => {
      setDirection(1);
      setActiveIndex((prev) => (prev + 1) % MODULES.length);
    }, 4800);
    return () => window.clearInterval(timer);
  }, [isAutoPlaying, isHoveringCarousel]);

  useEffect(() => {
    const track = trackRef.current;
    const card = cardRefs.current[activeIndex];
    if (!track || !card) return;
    const targetLeft =
      card.offsetLeft - track.clientWidth / 2 + card.clientWidth / 2;
    track.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });
  }, [activeIndex]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 overflow-x-clip">
      {/* Top Navigation Bar (Strict 3-Zone Contract) */}
      <header className="sticky top-0 z-40 bg-[#081116]/95 backdrop-blur border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3 sm:gap-8">
          <a
            href="#top"
            aria-label="MyHR Home"
            className="inline-flex items-center whitespace-nowrap shrink-0"
          >
            <BrandLogo surface="dark" size="md" />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a
              href="#platform"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Platform
            </a>
            <a
              href="#modules"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Modules
            </a>
            <a
              href="#workflows"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Workflows
            </a>
            <a
              href="#companies"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              For Companies
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onOpenLogin()}
              className="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Company Portal Login
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section (Deep Midnight Obsidian + Emerald Teal Contrast) */}
      <section id="top" className="bg-[#081116] text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            {/* Left Proposition */}
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-teal-400 tracking-wide mb-4">
                Common Cloud HRMS Platform · Multi-Company Workspaces
              </p>
              <h1
                className="font-display font-bold tracking-tight text-white leading-[1.08]"
                style={{
                  fontSize: 'clamp(2.25rem, 4vw, 3.65rem)',
                  textWrap: 'balance',
                }}
              >
                One lightweight HR platform built for every company.
              </h1>
              <p className="mt-5 text-base text-slate-300 leading-relaxed max-w-xl">
                Set up your company portal in minutes. Manage employee records,
                enforce 20–150m office geofence check-ins, approve leaves and WFH
                requests, export color-coded Excel registers, and issue PDF salary
                slips without enterprise bloat.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-5">
                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="px-6 py-3 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-sm font-semibold transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Register Your Company
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLogin()}
                  className="text-sm font-semibold text-slate-200 hover:text-teal-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign In with Employee ID →
                </button>
              </div>
            </div>

            {/* Right Architectural Visual & Live Platform Snapshot */}
            <div className="lg:col-span-6 flex">
              <div className="relative w-full min-h-[360px] lg:min-h-[430px] rounded-2xl overflow-hidden border border-white/10 bg-slate-900 flex flex-col justify-end p-4 sm:p-6">
                <img
                  src="/src/assets/images/company_campus_hero_1797263257079.jpg"
                  alt="Modern corporate headquarters campus"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-55"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#081116] via-[#081116]/60 to-transparent" />

                {/* Clean Overlay Snapshot */}
                <div className="relative z-10 bg-[#0D1A21]/95 backdrop-blur border border-white/15 rounded-xl p-4 sm:p-5 space-y-3 sm:space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div className="min-w-0">
                      <p className="text-xs text-teal-400 font-medium">
                        Multi-Tenant Workspace Architecture
                      </p>
                      <p className="font-display text-sm font-semibold text-white mt-0.5">
                        Dedicated Portal Per Registered Company
                      </p>
                    </div>
                    <span className="font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap shrink-0">
                      20–150m GPS
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-white/5 border border-white/10">
                      <p className="text-slate-400">Attendance</p>
                      <p className="font-semibold text-white mt-1">
                        Premises Verified
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-white/5 border border-white/10">
                      <p className="text-slate-400">Payroll</p>
                      <p className="font-semibold text-white mt-1">
                        PDF Salary Slips
                      </p>
                    </div>
                    <div className="p-3 rounded-lg bg-white/5 border border-white/10">
                      <p className="text-slate-400">HR Export</p>
                      <p className="font-semibold text-white mt-1">
                        Red / Yellow Excel
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Quantified Proof Strip */}
          <div className="mt-12 pt-8 border-t border-white/10 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="font-mono text-2xl font-bold text-teal-400 tabular-nums">
                20–150m
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Configurable GPS premises circle per office branch
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-bold text-white tabular-nums">
                100%
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Role-isolated payroll hidden from peer directories
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-bold text-amber-400 tabular-nums">
                Red / Yellow
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Automated Excel cell coding for absent & late logins
              </p>
            </div>
            <div>
              <p className="font-mono text-2xl font-bold text-white tabular-nums">
                &lt; 2 min
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Company onboarding with instant Admin workspace
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 10-Module Platform Carousel */}
      <section
        id="modules"
        className="py-16 lg:py-20 max-w-7xl mx-auto px-6"
        onMouseEnter={() => setIsHoveringCarousel(true)}
        onMouseLeave={() => setIsHoveringCarousel(false)}
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-teal-700 tracking-wide">
              01. Complete 10-Module HR Suite
            </p>
            <h2
              className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-2"
              style={{ textWrap: 'balance' }}
            >
              Every HR, workforce, and workplace module unified in MyHR.
            </h2>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Swipe or cycle through all 10 interactive modules—from hiring and
              Core HR to 20–150m GPS attendance, payroll slips, expenses, OKRs,
              engagement, asset custody, and helpdesk.
            </p>
          </div>

          {/* Carousel Controls Bar */}
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums px-2.5 py-1.5 rounded-lg bg-white border border-slate-200">
              {String(activeIndex + 1).padStart(2, '0')} / {MODULES.length}
            </span>
            <button
              type="button"
              onClick={() => setIsAutoPlaying((v) => !v)}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              aria-label={isAutoPlaying ? 'Pause carousel' : 'Play carousel'}
            >
              {isAutoPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-teal-700" />
                  <span className="hidden sm:inline">Auto</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 text-slate-500" />
                  <span className="hidden sm:inline">Paused</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => selectModuleAt(activeIndex - 1, true)}
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-[#081116] hover:text-white hover:border-[#081116] text-slate-700 transition-colors cursor-pointer"
              aria-label="Previous module"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => selectModuleAt(activeIndex + 1, true)}
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-[#081116] hover:text-white hover:border-[#081116] text-slate-700 transition-colors cursor-pointer"
              aria-label="Next module"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Smooth Horizontal Carousel Track */}
        <div className="relative mt-8">
          <div
            ref={trackRef}
            className="no-scrollbar flex items-stretch gap-3 overflow-x-auto scroll-smooth snap-x snap-mandatory py-2 px-0.5"
          >
            {MODULES.map((mod, idx) => {
              const active = idx === activeIndex;
              const ModIcon = mod.icon;
              return (
                <motion.button
                  key={mod.id}
                  ref={(el) => {
                    cardRefs.current[idx] = el;
                  }}
                  type="button"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.985 }}
                  onClick={() => selectModuleAt(idx, true)}
                  className={`relative snap-center shrink-0 w-[210px] sm:w-[225px] text-left p-4 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between overflow-hidden ${
                    active
                      ? 'bg-[#081116] text-white border-[#081116] shadow-lg shadow-slate-900/10'
                      : 'bg-white text-slate-900 border-slate-200 hover:border-teal-600/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                        active
                          ? 'bg-teal-600 text-white'
                          : 'bg-slate-100 text-teal-700'
                      }`}
                    >
                      <ModIcon className="w-4 h-4" />
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        active ? 'text-teal-400' : 'text-slate-400'
                      }`}
                    >
                      {mod.index}
                    </span>
                  </div>

                  <div className="mt-3.5">
                    <p className="font-display text-sm font-bold truncate">
                      {mod.shortLabel}
                    </p>
                    <p
                      className={`text-[11px] mt-1 line-clamp-2 leading-relaxed ${
                        active ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {mod.title}
                    </p>
                  </div>

                  {active && (
                    <motion.div
                      layoutId="activeModuleBar"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-x-0 bottom-0 h-1 bg-teal-500"
                    />
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Smooth Sliding Active Module Spotlight Stage */}
        <div className="mt-5 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={activeModule.id}
              custom={direction}
              initial={{ opacity: 0, x: direction >= 0 ? 36 : -36 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction >= 0 ? -36 : 36 }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              className="grid grid-cols-1 lg:grid-cols-12"
            >
              {/* Left Narrative & Capabilities */}
              <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 shrink-0">
                        <activeModule.icon className="w-4 h-4" />
                      </div>
                      <p className="text-xs font-mono text-teal-700 font-semibold">
                        Module {activeModule.index} · {activeModule.shortLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenLogin()}
                      className="px-4 py-2 rounded-lg bg-[#081116] hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 w-fit inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      Open in Portal
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-4 tracking-tight">
                    {activeModule.title}
                  </h3>
                  <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
                    {activeModule.summary}
                  </p>

                  <div className="mt-5 space-y-2.5">
                    {activeModule.points.map((pt, i) => (
                      <motion.div
                        key={pt}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.06 * i, duration: 0.25 }}
                        className="flex items-start gap-2.5 text-xs text-slate-700"
                      >
                        <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </motion.div>
                    ))}
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 flex items-start gap-2 text-xs text-slate-600">
                  <Sparkles className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-900 font-semibold">
                      Operational Impact:{' '}
                    </strong>
                    {activeModule.outcome}
                  </span>
                </div>
              </div>

              {/* Right Dark Architectural Interactive Preview */}
              <div className="lg:col-span-5 bg-[#081116] text-white p-6 sm:p-8 flex flex-col justify-between border-t lg:border-t-0 lg:border-l border-slate-800">
                <div>
                  <div className="flex items-center justify-between gap-2 pb-4 border-b border-white/10">
                    <p className="text-xs font-semibold text-teal-400">
                      {activeModule.previewHeader}
                    </p>
                    <span className="font-mono text-[11px] text-slate-400">
                      LIVE VIEW
                    </span>
                  </div>

                  <div className="mt-4 space-y-3">
                    {activeModule.previewRows.map((row, idx) => (
                      <motion.div
                        key={row.label}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.07 * idx, duration: 0.25 }}
                        whileHover={{ x: 4 }}
                        className="p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {row.label}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                            {row.meta}
                          </p>
                        </div>
                        <span className="font-mono text-xs font-semibold text-teal-300 whitespace-nowrap shrink-0">
                          {row.stat}
                        </span>
                      </motion.div>
                    ))}
                  </div>
                </div>

                {/* Carousel Step Progress Track */}
                <div className="mt-6 pt-4 border-t border-white/10">
                  <div className="flex items-center gap-1.5">
                    {MODULES.map((mod, idx) => (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => selectModuleAt(idx, true)}
                        aria-label={`Jump to ${mod.shortLabel}`}
                        className={`h-1.5 rounded-sm transition-all cursor-pointer ${
                          idx === activeIndex
                            ? 'flex-[2.5] bg-teal-400'
                            : 'flex-1 bg-white/15 hover:bg-white/35'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span>Click any step or swipe cards above</span>
                    <button
                      type="button"
                      onClick={() => selectModuleAt(activeIndex + 1, true)}
                      className="font-semibold text-teal-400 hover:text-teal-300 cursor-pointer whitespace-nowrap"
                    >
                      Next: {MODULES[(activeIndex + 1) % MODULES.length].shortLabel} →
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </section>

      {/* Asymmetric Bento Capabilities Grid */}
      <section
        id="workflows"
        className="py-16 bg-slate-100/70 border-y border-slate-200"
      >
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold text-teal-700 tracking-wide">
                02. Precision Controls
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-2">
                Built around real office rules and data boundaries.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onOpenLogin()}
              className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Live Workspace →
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Large Span 2 Card: Premises Geofence */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div className="max-w-md">
                <div className="flex items-center gap-2 text-xs font-semibold text-teal-700">
                  <MapPin className="w-4 h-4" />
                  <span>Geofenced Check-In & Check-Out</span>
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 mt-2">
                  20m to 150m Office Circle Enforcement
                </h3>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  Employees must be physically inside the configured office radius
                  to clock in or out. For remote teams or employees with approved
                  WFH requests, the location check disables automatically.
                </p>
              </div>
              <div className="shrink-0 p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-4">
                <svg width="96" height="96" viewBox="0 0 96 96" aria-hidden="true">
                  <circle
                    cx="48"
                    cy="48"
                    r="42"
                    fill="none"
                    stroke="#CBD5E1"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx="48"
                    cy="48"
                    r="28"
                    fill="#CCFBF1"
                    stroke="#0D9488"
                    strokeWidth="1.5"
                  />
                  <circle cx="48" cy="48" r="4.5" fill="#0F172A" />
                  <circle
                    cx="61"
                    cy="37"
                    r="4"
                    fill="#0D9488"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                </svg>
                <div className="text-xs">
                  <p className="font-mono font-bold text-slate-900">25m Zone</p>
                  <p className="text-slate-500 mt-0.5">Server verified</p>
                </div>
              </div>
            </div>

            {/* Span 1 Card: Role Privacy */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-teal-700">
                  <Lock className="w-4 h-4" />
                  <span>Admin & Role Boundaries</span>
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 mt-2">
                  Salary Privacy & Admin Control
                </h3>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  Employees view colleagues&apos; basic work details while
                  salary, bank, and tax figures remain strictly isolated. Only
                  the company Admin can edit profiles and reset passwords.
                </p>
              </div>
              <p className="mt-4 pt-3 border-t border-slate-100 text-xs font-mono text-slate-500">
                ADMIN · HR · EMPLOYEE RBAC
              </p>
            </div>

            {/* Span 1 Card: Excel Export */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-teal-700">
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Month-End HR Register</span>
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900 mt-2">
                  Styled Excel (.xlsx) Export
                </h3>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  HR downloads a complete monthly attendance sheet where absent
                  days are highlighted in red and late logins are highlighted in
                  yellow.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-3 text-xs font-mono">
                <span className="px-2 py-0.5 rounded bg-red-100 text-red-900 font-semibold">
                  A · Absent
                </span>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                  L · Late
                </span>
              </div>
            </div>

            {/* Large Span 2 Card: Multi-Company Shared Platform */}
            <div
              id="platform"
              className="lg:col-span-2 bg-[#081116] text-white border border-slate-800 rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6"
            >
              <div className="max-w-lg">
                <div className="flex items-center gap-2 text-xs font-semibold text-teal-400">
                  <Building2 className="w-4 h-4" />
                  <span>Common Multi-Company Platform</span>
                </div>
                <h3 className="font-display text-lg font-bold text-white mt-2">
                  Independent Portals for Any Company
                </h3>
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                  Every organization receives its own company code, office
                  coordinates, employee roster, holiday calendar, and Admin
                  console—keeping company records completely separate.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenRegister}
                className="px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Create Company Portal
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* For Companies Section: Active Workspaces + Quick Entry */}
      <section id="companies" className="py-16 lg:py-20 max-w-7xl mx-auto px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold text-teal-700 tracking-wide">
              03. For Companies & Teams
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-2">
              Enter your company portal or onboard a new team.
            </h2>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Select an existing organization below to sign in with your Employee
              ID and password, or register a brand-new company workspace in one
              step.
            </p>

            <div className="mt-6 space-y-3 text-xs text-slate-600">
              <div className="flex items-center gap-2.5">
                <Users className="w-4 h-4 text-teal-600 shrink-0" />
                <span>Unlimited employee profiles & department mapping</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CalendarCheck className="w-4 h-4 text-teal-600 shrink-0" />
                <span>Live attendance calendar, leaves & WFH tracking</span>
              </div>
              <div className="flex items-center gap-2.5">
                <CreditCard className="w-4 h-4 text-teal-600 shrink-0" />
                <span>PDF salary slips & role-restricted compensation</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Inbox className="w-4 h-4 text-teal-600 shrink-0" />
                <span>Centralized HR approval inbox & Excel reports</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Registered Company Portals ({companies.length})
                </h3>
                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                >
                  + Register Company
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {companies.map((comp) => (
                  <div
                    key={comp.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {comp.companyName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Code:{' '}
                        <span className="font-mono font-semibold text-slate-700">
                          {comp.companyCode}
                        </span>{' '}
                        · {comp.headquartersName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenLogin(comp.companyCode)}
                      className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Sign In to {comp.companyCode}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-xl bg-teal-50/70 border border-teal-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-teal-700 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-teal-950">
                    Ready to launch your own company workspace?
                  </p>
                  <p className="text-xs text-teal-800 mt-0.5">
                    Create your unique company code, Admin credentials, and GPS
                    office boundary immediately.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenRegister}
                className="px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Register Company
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Corporate Footer */}
      <footer className="bg-[#081116] text-slate-400 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <BrandLogo surface="dark" size="md" />
            <p className="text-xs text-slate-400 mt-1.5">
              Multi-Company Workforce, Geofenced Attendance & Payroll Platform
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <a href="#modules" className="hover:text-white transition-colors">
              Modules
            </a>
            <a href="#workflows" className="hover:text-white transition-colors">
              Workflows
            </a>
            <a href="#companies" className="hover:text-white transition-colors">
              For Companies
            </a>
            <button
              type="button"
              onClick={() => onOpenLogin()}
              className="text-teal-400 hover:text-teal-300 font-semibold cursor-pointer"
            >
              Portal Login
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
