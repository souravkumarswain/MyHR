import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Briefcase,
  Building2,
  CalendarCheck,
  ChevronRight,
  CreditCard,
  HeartHandshake,
  Home,
  Laptop,
  LifeBuoy,
  LogOut,
  Menu,
  Receipt,
  Shield,
  Target,
  Users,
  X,
} from 'lucide-react';
import type {
  Announcement,
  AttendanceRecord,
  BootstrapStatus,
  CompanySummary,
  Department,
  Holiday,
  LeaveBalance,
  LevelLeavePolicy,
  OfficeBranch,
  OfficeSettings,
  PrivateEmployee,
  PublicEmployee,
} from './types';
import { apiFetch } from './lib/api';
import { getSafeCompanyLogoSrc } from './lib/companyLogo';
import { LandingPage } from './components/LandingPage';
import { PortalLogin } from './components/PortalLogin';
import { DashboardHome, type NavSection } from './components/DashboardHome';
import { AttendanceAndRequests } from './components/AttendanceAndRequests';
import { DirectoryAndStructure } from './components/DirectoryAndStructure';
import { MyProfileAndPayroll } from './components/MyProfileAndPayroll';
const AdminConsole = lazy(() =>
  import('./components/AdminConsole').then((m) => ({ default: m.AdminConsole }))
);
import { CompanyDetailsView } from './components/CompanyDetailsView';
import { BrandLogo } from './components/BrandLogo';
import { EmployeeAvatar } from './components/EmployeeAvatar';
import {
  WorkAnniversaryModal,
  getWorkAnniversaryInfo,
} from './components/WorkAnniversaryModal';
import {
  ExpenseView,
  PerformanceView,
  RecruitmentView,
} from './components/OperationsSuite';
import {
  AssetView,
  EngagementView,
  HelpdeskView,
} from './components/WorkplaceSuite';

interface DashboardData {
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
  pendingHelpdeskCount: number;
  pendingRecruitmentCount: number;
  announcements: Announcement[];
  upcomingHolidays: Holiday[];
  teamSnapshot: PublicEmployee[];
}

export default function App() {
  const [bootstrap, setBootstrap] = useState<BootstrapStatus | null>(null);
  const [bootError, setBootError] = useState('');

  // Session state kept strictly in memory
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PrivateEmployee | null>(null);
  const [settings, setSettings] = useState<OfficeSettings | null>(null);
  const [leaveBalance, setLeaveBalance] = useState<LeaveBalance>({
    casualTotal: 12,
    casualUsed: 0,
    sickTotal: 8,
    sickUsed: 0,
    earnedTotal: 15,
    earnedUsed: 0,
    wfhUsedThisMonth: 0,
  });
  const [todayAttendance, setTodayAttendance] =
    useState<AttendanceRecord | null>(null);
  const [isWfhAllowedToday, setIsWfhAllowedToday] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [employees, setEmployees] = useState<PublicEmployee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [levelLeavePolicies, setLevelLeavePolicies] = useState<LevelLeavePolicy[]>([]);
  const [branches, setBranches] = useState<OfficeBranch[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  const [activeNav, setActiveNav] = useState<NavSection>('home');
  const [subTabHint, setSubTabHint] = useState<string | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unauthView, setUnauthView] = useState<'landing' | 'login' | 'register'>(
    'landing'
  );
  const [selectedCompanyCode, setSelectedCompanyCode] = useState<
    string | undefined
  >(undefined);
  const [dismissedAnniversaryKey, setDismissedAnniversaryKey] = useState<
    string | null
  >(null);
  const [manualAnniversaryOpen, setManualAnniversaryOpen] = useState(false);
  const [seenWorkforceAnniversaryKey, setSeenWorkforceAnniversaryKey] =
    useState<string | null>(null);

  const fetchBootstrap = useCallback(() => {
    apiFetch<BootstrapStatus>('/api/auth/bootstrap-status', null)
      .then(setBootstrap)
      .catch((err) => {
        setBootError(
          err instanceof Error ? err.message : 'Unable to reach MyHR server.'
        );
      });
  }, []);

  useEffect(() => {
    fetchBootstrap();
  }, [fetchBootstrap]);

  const loadWorkspace = useCallback(async (authToken: string) => {
    try {
      const [meRes, dashRes, empRes, structRes] = await Promise.all([
        apiFetch<{
          user: PrivateEmployee;
          settings: OfficeSettings;
          leaveBalance: LeaveBalance;
          todayAttendance: AttendanceRecord | null;
          isWfhAllowedToday: boolean;
        }>('/api/me', authToken),
        apiFetch<DashboardData>('/api/dashboard', authToken),
        apiFetch<{ employees: PublicEmployee[] }>('/api/employees', authToken),
        apiFetch<{
          departments: Department[];
          levelLeavePolicies: LevelLeavePolicy[];
          branches: OfficeBranch[];
          holidays: Holiday[];
          announcements: Announcement[];
        }>('/api/structure', authToken),
      ]);

      setUser(meRes.user);
      setSettings(meRes.settings);
      setLeaveBalance(meRes.leaveBalance);
      setTodayAttendance(meRes.todayAttendance);
      setIsWfhAllowedToday(meRes.isWfhAllowedToday);
      setDashboard(dashRes);
      setEmployees(empRes.employees);
      setDepartments(structRes.departments);
      setLevelLeavePolicies(structRes.levelLeavePolicies || []);
      setBranches(structRes.branches);
      setHolidays(structRes.holidays);
      setAnnouncements(structRes.announcements || []);
    } catch {
      setToken(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    loadWorkspace(token);
    const intervalId = window.setInterval(() => {
      loadWorkspace(token);
    }, 20000);
    const handleFocus = () => {
      loadWorkspace(token);
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [token, loadWorkspace]);

  const handleAuthenticated = (data: {
    token: string;
    user: PrivateEmployee;
    settings: OfficeSettings;
    companies?: CompanySummary[];
  }) => {
    setToken(data.token);
    setUser(data.user);
    setSettings(data.settings);
    setActiveNav('home');
    setDismissedAnniversaryKey(null);
    setManualAnniversaryOpen(false);
    setSeenWorkforceAnniversaryKey(null);
    setBootstrap((prev) =>
      prev
        ? {
            ...prev,
            needsAdminSetup:
              data.settings.companyCode?.toUpperCase() === 'MYHR'
                ? false
                : prev.needsAdminSetup,
            companies: data.companies || prev.companies,
          }
        : prev
    );
    fetchBootstrap();
  };

  const handleSignOut = () => {
    const activeToken = token;
    if (activeToken) {
      void fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` },
      }).catch(() => {});
    }
    setToken(null);
    setUser(null);
    setDashboard(null);
    setActiveNav('home');
    setDismissedAnniversaryKey(null);
    setManualAnniversaryOpen(false);
    setSeenWorkforceAnniversaryKey(null);
    setSelectedCompanyCode(undefined);
    setUnauthView('landing');
    fetchBootstrap();
  };

  const todayAnniversaryEmployeeIds = employees
    .filter(
      (emp) =>
        emp.status === 'ACTIVE' &&
        getWorkAnniversaryInfo(emp.joiningDate).isAnniversaryToday
    )
    .map((emp) => emp.id)
    .sort();
  const nowDate = new Date();
  const todayLocalIso = `${nowDate.getFullYear()}-${String(
    nowDate.getMonth() + 1
  ).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
  const workforceAnniversaryKey =
    todayAnniversaryEmployeeIds.length > 0 && token
      ? `${token}:${todayLocalIso}:${todayAnniversaryEmployeeIds.join(',')}`
      : null;

  useEffect(() => {
    if (activeNav === 'directory' && workforceAnniversaryKey) {
      setSeenWorkforceAnniversaryKey(workforceAnniversaryKey);
    }
  }, [activeNav, workforceAnniversaryKey]);

  const handleNavigate = (section: NavSection, subTab?: string) => {
    if (section === 'directory' && workforceAnniversaryKey) {
      setSeenWorkforceAnniversaryKey(workforceAnniversaryKey);
    }
    setActiveNav(section);
    setSubTabHint(subTab);
    setMobileMenuOpen(false);
  };

  if (bootError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-md w-full text-center">
          <BrandLogo surface="badge" size="sm" className="mb-3" />
          <h1 className="font-display text-lg font-bold text-slate-900">
            MyHR Connection Issue
          </h1>
          <p className="text-xs text-slate-600 mt-2">{bootError}</p>
        </div>
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <BrandLogo surface="badge" size="sm" />
        <div className="text-sm font-medium text-slate-500">
          Loading MyHR portal...
        </div>
      </div>
    );
  }

  if (!token || !user || !settings) {
    if (unauthView === 'landing') {
      return (
        <LandingPage
          companies={bootstrap.companies}
          onOpenLogin={(code) => {
            setSelectedCompanyCode(code);
            fetchBootstrap();
            setUnauthView('login');
          }}
          onOpenRegister={() => {
            fetchBootstrap();
            setUnauthView('register');
          }}
        />
      );
    }

    return (
      <PortalLogin
        bootstrap={bootstrap}
        initialMode={unauthView === 'register' ? 'register' : 'login'}
        initialCompanyCode={selectedCompanyCode}
        onRefreshBootstrap={fetchBootstrap}
        onBackToLanding={() => {
          setSelectedCompanyCode(undefined);
          fetchBootstrap();
          setUnauthView('landing');
        }}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const isHrOrAdmin = user.role === 'ADMIN' || user.role === 'HR';

  const navItems: {
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'home', label: 'Me / Home', icon: Home },
    { id: 'payroll', label: 'Core HR & Payroll', icon: CreditCard },
    { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
    { id: 'directory', label: 'Workforce', icon: Users },
    { id: 'recruitment', label: 'Recruitment', icon: Briefcase },
    { id: 'expense', label: 'Expense', icon: Receipt },
    { id: 'performance', label: 'Performance', icon: Target },
    { id: 'engagement', label: 'Engagement', icon: HeartHandshake },
    ...(isHrOrAdmin
      ? [{ id: 'asset' as NavSection, label: 'Asset', icon: Laptop }]
      : []),
    { id: 'helpdesk', label: 'Helpdesk', icon: LifeBuoy },
    ...(user.role === 'ADMIN'
      ? [{ id: 'admin' as NavSection, label: 'Admin Console', icon: Shield }]
      : []),
  ];

  const MOBILE_HIDDEN_SECTIONS: Set<NavSection> = new Set([
    'recruitment',
    'expense',
    'performance',
    'engagement',
    'asset',
    'admin',
  ]);
  const mobileNavItems = navItems.filter(
    (item) => !MOBILE_HIDDEN_SECTIONS.has(item.id)
  );

  const sectionTitleMap: Record<NavSection, string> = {
    home: 'Me / Workspace Home',
    payroll: 'Core HR & Payroll Management',
    attendance: 'Time Office, Attendance & Leaves',
    directory: 'Workforce Management & Structure',
    recruitment: 'Recruitment & Hiring Pipeline',
    expense: 'Expense Management',
    performance: 'Performance Management & OKRs',
    engagement: 'Employee Engagement',
    asset: 'Asset Management',
    helpdesk: 'HR & IT Helpdesk',
    company: 'Company Details',
    admin: 'Admin Control Center',
  };

  const anniversaryInfo = getWorkAnniversaryInfo(user.joiningDate);
  const sessionAnniversaryKey = `${token}:${user.id}`;
  const showAnniversaryModal =
    anniversaryInfo.isAnniversaryToday &&
    (manualAnniversaryOpen || dismissedAnniversaryKey !== sessionAnniversaryKey);

  const helpdeskBadgeCount = dashboard?.pendingHelpdeskCount ?? 0;
  const recruitmentBadgeCount = dashboard?.pendingRecruitmentCount ?? 0;
  const showWorkforceAnniversarySign =
    Boolean(workforceAnniversaryKey) &&
    seenWorkforceAnniversaryKey !== workforceAnniversaryKey &&
    activeNav !== 'directory';

  const renderNavIndicator = (sectionId: NavSection, active: boolean) => {
    if (sectionId === 'helpdesk' && helpdeskBadgeCount > 0) {
      return (
        <span
          className={`ml-auto min-w-[20px] h-5 px-1.5 rounded-md text-[10px] font-mono font-bold tabular-nums inline-flex items-center justify-center shrink-0 ${
            active
              ? 'bg-white text-teal-800 shadow-sm'
              : 'bg-amber-400 text-slate-950 shadow-sm'
          }`}
          title={`${helpdeskBadgeCount} unresolved helpdesk ${
            helpdeskBadgeCount === 1 ? 'ticket' : 'tickets'
          }`}
        >
          {helpdeskBadgeCount > 99 ? '99+' : helpdeskBadgeCount}
        </span>
      );
    }

    if (sectionId === 'recruitment' && isHrOrAdmin && recruitmentBadgeCount > 0) {
      return (
        <span
          className={`ml-auto min-w-[20px] h-5 px-1.5 rounded-md text-[10px] font-mono font-bold tabular-nums inline-flex items-center justify-center shrink-0 ${
            active
              ? 'bg-white text-teal-800 shadow-sm'
              : 'bg-amber-400 text-slate-950 shadow-sm'
          }`}
          title={`${recruitmentBadgeCount} open ${
            recruitmentBadgeCount === 1 ? 'application' : 'applications'
          } awaiting decision`}
        >
          {recruitmentBadgeCount > 99 ? '99+' : recruitmentBadgeCount}
        </span>
      );
    }

    if (sectionId === 'directory' && showWorkforceAnniversarySign) {
      return (
        <span
          className="ml-auto inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-bold shrink-0 shadow-sm"
          title="Employee work anniversary today — open Workforce to view"
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-slate-950 opacity-50" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-slate-950" />
          </span>
          <Bell className="w-3 h-3" />
        </span>
      );
    }

    return null;
  };

  const safeCompanyLogoSrc = getSafeCompanyLogoSrc(settings.logoUrl);

  return (
    <div className="min-h-screen w-full max-w-full bg-slate-50 flex overflow-x-clip">
      {showAnniversaryModal && (
        <WorkAnniversaryModal
          user={user}
          settings={settings}
          years={anniversaryInfo.years}
          ordinal={anniversaryInfo.ordinal}
          onClose={() => {
            setDismissedAnniversaryKey(sessionAnniversaryKey);
            setManualAnniversaryOpen(false);
          }}
        />
      )}
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#081116] text-white border-r border-slate-900">
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center shrink-0">
          <BrandLogo surface="dark" size="md" />
        </div>

        <div className="px-4 py-4 border-b border-slate-800/80 shrink-0">
          <div className="flex items-center gap-3">
            <EmployeeAvatar
              avatarUrl={user.avatarUrl}
              gender={user.gender}
              name={user.fullName}
              className="w-10 h-10 rounded-full border border-slate-700 shrink-0"
              emojiTextClass="text-lg"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {user.fullName}
              </p>
              <p className="text-xs font-mono text-slate-400 truncate">
                {user.employeeCode} · {user.role}
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto sidebar-scroll">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`relative w-full flex items-center gap-3 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
                {renderNavIndicator(item.id, active)}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <button
            type="button"
            onClick={() => handleNavigate('company')}
            className={`w-full text-left px-3 py-2.5 rounded-lg text-xs transition-colors border cursor-pointer group ${
              activeNav === 'company'
                ? 'bg-teal-600/20 border-teal-500/60 text-white'
                : 'bg-slate-900/90 hover:bg-slate-800/90 border-slate-800/80 text-slate-300'
            }`}
            title="View Company Details"
          >
            <div className="flex items-center justify-between gap-2">
              <p
                className={`flex items-center gap-1.5 min-w-0 font-semibold ${
                  activeNav === 'company'
                    ? 'text-white'
                    : 'text-slate-200 group-hover:text-white'
                }`}
              >
                {safeCompanyLogoSrc ? (
                  <img
                    src={safeCompanyLogoSrc}
                    alt={`${settings.companyName} logo`}
                    className="w-5 h-5 rounded bg-white/95 object-contain p-0.5 shrink-0"
                  />
                ) : (
                  <Building2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activeNav === 'company' ? 'text-teal-400' : 'text-slate-400'
                    }`}
                  />
                )}
                <span className="truncate">{settings.companyName}</span>
              </p>
              <ChevronRight
                className={`w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                  activeNav === 'company' ? 'text-teal-300' : 'text-slate-500'
                }`}
              />
            </div>
            <p
              className={`text-[11px] mt-1 truncate ${
                activeNav === 'company' ? 'text-teal-200/90' : 'text-slate-500'
              }`}
            >
              {settings.headquartersName}
            </p>
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-900 flex items-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#081116] text-white flex flex-col h-full z-10">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <BrandLogo surface="dark" size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto sidebar-scroll">
              {mobileNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`relative w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      active
                        ? 'bg-teal-600 text-white'
                        : 'text-slate-300 hover:bg-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                    {renderNavIndicator(item.id, active)}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800 space-y-3">
              <button
                type="button"
                onClick={() => handleNavigate('company')}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-xs transition-colors border cursor-pointer ${
                  activeNav === 'company'
                    ? 'bg-teal-600/20 border-teal-500/60 text-white'
                    : 'bg-slate-900/90 hover:bg-slate-800/90 border-slate-800/80 text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 min-w-0 font-semibold text-slate-200">
                    {safeCompanyLogoSrc ? (
                      <img
                        src={safeCompanyLogoSrc}
                        alt={`${settings.companyName} logo`}
                        className="w-5 h-5 rounded bg-white/95 object-contain p-0.5 shrink-0"
                      />
                    ) : (
                      <Building2 className="w-3.5 h-3.5 shrink-0 text-teal-400" />
                    )}
                    <span className="truncate">{settings.companyName}</span>
                  </p>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                </div>
                <p className="text-[11px] text-slate-500 mt-1 truncate">
                  {settings.headquartersName}
                </p>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-900 flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 max-w-full">
        {/* Top Header */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-3 sm:px-8 py-3.5 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 sm:gap-2 text-xs text-slate-500 min-w-0">
              <button
                type="button"
                onClick={() => handleNavigate('company')}
                className="font-medium text-slate-900 hover:text-teal-700 inline-flex items-center gap-1.5 min-w-0 truncate cursor-pointer"
                title="View Company Details"
              >
                {safeCompanyLogoSrc && (
                  <img
                    src={safeCompanyLogoSrc}
                    alt={`${settings.companyName} logo`}
                    className="w-5 h-5 rounded border border-slate-200 bg-white object-contain p-0.5 shrink-0"
                  />
                )}
                <span className="truncate">{settings.companyName}</span>
              </button>
              <span aria-hidden="true" className="shrink-0">/</span>
              <span className="truncate">{sectionTitleMap[activeNav]}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
              {user.department} ·{' '}
              <span className="font-mono text-slate-800">{user.employeeCode}</span>
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0 w-full max-w-7xl mx-auto p-4 sm:p-8 overflow-x-clip">
          {activeNav === 'home' && dashboard && (
            <DashboardHome
              token={token}
              user={user}
              settings={settings}
              leaveBalance={leaveBalance}
              todayAttendance={todayAttendance}
              isWfhAllowedToday={isWfhAllowedToday}
              teamSnapshot={dashboard.teamSnapshot}
              counts={dashboard.counts}
              pendingLeavesCount={dashboard.pendingLeavesCount}
              pendingWfhCount={dashboard.pendingWfhCount}
              announcements={dashboard.announcements}
              upcomingHolidays={dashboard.upcomingHolidays}
              onRefresh={() => loadWorkspace(token)}
              onNavigate={handleNavigate}
            />
          )}

          {activeNav === 'attendance' && (
            <AttendanceAndRequests
              token={token}
              user={user}
              settings={settings}
              employees={employees}
              holidays={holidays}
              leaveBalance={leaveBalance}
              initialSubTab={subTabHint}
              onRefreshParent={() => loadWorkspace(token)}
            />
          )}

          {activeNav === 'directory' && (
            <DirectoryAndStructure
              employees={employees}
              departments={departments}
              branches={branches}
              holidays={holidays}
              settings={settings}
              initialSubTab={subTabHint}
            />
          )}

          {activeNav === 'payroll' && (
            <MyProfileAndPayroll
              token={token}
              user={user}
              settings={settings}
              branches={branches}
              onRefresh={() => loadWorkspace(token)}
              onCelebrateAnniversary={
                anniversaryInfo.isAnniversaryToday
                  ? () => setManualAnniversaryOpen(true)
                  : undefined
              }
            />
          )}

          {activeNav === 'recruitment' && (
            <RecruitmentView
              token={token}
              user={user}
              departments={departments}
              onRefresh={() => loadWorkspace(token)}
            />
          )}

          {activeNav === 'expense' && (
            <ExpenseView token={token} user={user} />
          )}

          {activeNav === 'performance' && (
            <PerformanceView
              token={token}
              user={user}
              employees={employees}
            />
          )}

          {activeNav === 'engagement' && (
            <EngagementView
              token={token}
              user={user}
              employees={employees}
            />
          )}

          {activeNav === 'asset' && isHrOrAdmin && (
            <AssetView
              token={token}
              user={user}
              employees={employees}
            />
          )}

          {activeNav === 'helpdesk' && (
            <HelpdeskView
              token={token}
              user={user}
              onRefresh={() => loadWorkspace(token)}
            />
          )}

          {activeNav === 'company' && (
            <CompanyDetailsView
              token={token}
              user={user}
              settings={settings}
              branches={branches}
              departments={departments}
              employees={employees}
              onUpdated={() => loadWorkspace(token)}
              onEditInAdmin={
                user.role === 'ADMIN'
                  ? () => handleNavigate('admin', 'company')
                  : undefined
              }
            />
          )}

          {activeNav === 'admin' && user.role === 'ADMIN' && (
            <Suspense
              fallback={
                <div className="py-12 text-center text-xs text-slate-500">
                  Loading Admin Console...
                </div>
              }
            >
              <AdminConsole
                token={token}
                currentUserId={user.id}
                employees={employees}
                departments={departments}
                levelLeavePolicies={levelLeavePolicies}
                branches={branches}
                holidays={holidays}
                announcements={announcements}
                settings={settings}
                initialFocusSection={subTabHint}
                onRefresh={() => loadWorkspace(token)}
              />
            </Suspense>
          )}
        </main>
      </div>
    </div>
  );
}
