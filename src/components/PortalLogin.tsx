import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react';
import type {
  BootstrapStatus,
  CompanySummary,
  OfficeSettings,
  PrivateEmployee,
} from '../types';
import { apiFetch } from '../lib/api';
import { BrandLogo } from './BrandLogo';

interface PortalLoginProps {
  bootstrap: BootstrapStatus;
  initialMode?: 'login' | 'register';
  initialCompanyCode?: string;
  onRefreshBootstrap?: () => void;
  onBackToLanding: () => void;
  onAuthenticated: (data: {
    token: string;
    user: PrivateEmployee;
    settings: OfficeSettings;
    companies?: CompanySummary[];
  }) => void;
}

export const PortalLogin: React.FC<PortalLoginProps> = ({
  bootstrap,
  initialMode = 'login',
  initialCompanyCode,
  onRefreshBootstrap,
  onBackToLanding,
  onAuthenticated,
}) => {
  const getPreferredCompanyCode = () => {
    if (initialCompanyCode) return initialCompanyCode.toUpperCase();
    if (bootstrap.needsAdminSetup && bootstrap.companies.length > 1) {
      const otherCompany = [...bootstrap.companies]
        .reverse()
        .find((c) => c.companyCode.toUpperCase() !== 'MYHR');
      if (otherCompany) return otherCompany.companyCode;
    }
    return bootstrap.companies[0]?.companyCode || 'MYHR';
  };

  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [companyCode, setCompanyCode] = useState(getPreferredCompanyCode);
  const [employeeCode, setEmployeeCode] = useState('ADMIN-001');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // First-run default company setup states
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [companyName, setCompanyName] = useState(bootstrap.companyName);
  const [headquartersName, setHeadquartersName] = useState(
    bootstrap.headquartersName
  );
  const [applyToStarterRoster, setApplyToStarterRoster] = useState(true);

  // Register new company states
  const [regCode, setRegCode] = useState('');
  const [regName, setRegName] = useState('');
  const [regHq, setRegHq] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regAdminName, setRegAdminName] = useState('');
  const [regAdminEmail, setRegAdminEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Admin-only forgot password states
  const [forgotStep, setForgotStep] = useState<'request' | 'confirm'>('request');
  const [forgotAdminId, setForgotAdminId] = useState('ADMIN-001');
  const [forgotAdminEmail, setForgotAdminEmail] = useState('');
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [showForgotPassword, setShowForgotPassword] = useState(false);

  const [gpsStatus, setGpsStatus] = useState<string>('');
  const [gpsCoords, setGpsCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);

  useEffect(() => {
    onRefreshBootstrap?.();
  }, [onRefreshBootstrap]);

  useEffect(() => {
    if (initialCompanyCode) {
      setCompanyCode(initialCompanyCode.toUpperCase());
      return;
    }
    const exists = bootstrap.companies.some(
      (c) => c.companyCode.toUpperCase() === companyCode.toUpperCase()
    );
    if (!exists && bootstrap.companies.length > 0) {
      setCompanyCode(getPreferredCompanyCode());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCompanyCode, bootstrap.companies]);

  const handleCaptureOfficeGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS not supported in this browser.');
      return;
    }
    setGpsStatus('Detecting current coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        });
        setGpsStatus(
          `Captured HQ (${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)})`
        );
      },
      () => {
        setGpsStatus('Location access declined — using default HQ coordinates.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const getPasswordValidationError = (pwd: string): string | null => {
    const trimmed = pwd.trim();
    if (trimmed.length < 8 || trimmed.length > 128) {
      return 'Password must be 8–128 characters.';
    }
    if (!/[A-Za-z]/.test(trimmed) || !/[0-9]/.test(trimmed)) {
      return 'Password must include at least one letter and one number.';
    }
    return null;
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const pwdErr = getPasswordValidationError(setupPassword);
    if (pwdErr) {
      setError(pwdErr);
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        user: PrivateEmployee;
        settings: OfficeSettings;
      }>('/api/auth/claim-admin', null, {
        method: 'POST',
        body: JSON.stringify({
          password: setupPassword.trim(),
          companyName,
          headquartersName,
          applyToStarterRoster,
          ...(gpsCoords || {}),
        }),
      });
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const pwdErr = getPasswordValidationError(regPassword);
    if (pwdErr) {
      setError(pwdErr);
      return;
    }
    if (regPassword !== regPasswordConfirm) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        user: PrivateEmployee;
        settings: OfficeSettings;
        companies?: CompanySummary[];
      }>('/api/companies/register', null, {
        method: 'POST',
        body: JSON.stringify({
          companyCode: regCode.trim().toUpperCase(),
          companyName: regName.trim(),
          headquartersName: regHq.trim() || `${regName.trim()} HQ`,
          address: regAddress.trim() || 'Corporate Headquarters',
          adminName: regAdminName.trim(),
          adminEmail: regAdminEmail.trim(),
          adminPassword: regPassword,
          ...(gpsCoords || {}),
        }),
      });
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Company registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{
        token: string;
        user: PrivateEmployee;
        settings: OfficeSettings;
      }>('/api/auth/login', null, {
        method: 'POST',
        body: JSON.stringify({
          companyCode: companyCode.trim().toUpperCase(),
          employeeCode: employeeCode.trim().toUpperCase(),
          password,
        }),
      });
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        '/api/auth/admin-forgot-password/request',
        null,
        {
          method: 'POST',
          body: JSON.stringify({
            companyCode: companyCode.trim().toUpperCase(),
            employeeCode: forgotAdminId.trim().toUpperCase(),
            adminEmail: forgotAdminEmail.trim(),
          }),
        }
      );
      setSuccessMsg(res.message);
      setForgotStep('confirm');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not send reset code.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleForgotConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    const pwdErr = getPasswordValidationError(forgotNewPassword);
    if (pwdErr) {
      setError(pwdErr);
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        '/api/auth/admin-forgot-password/confirm',
        null,
        {
          method: 'POST',
          body: JSON.stringify({
            companyCode: companyCode.trim().toUpperCase(),
            employeeCode: forgotAdminId.trim().toUpperCase(),
            adminEmail: forgotAdminEmail.trim(),
            resetCode: forgotCode.trim(),
            newPassword: forgotNewPassword,
          }),
        }
      );
      setEmployeeCode(forgotAdminId.trim().toUpperCase());
      setPassword('');
      setForgotCode('');
      setForgotNewPassword('');
      setForgotConfirmPassword('');
      setForgotStep('request');
      setMode('login');
      setSuccessMsg(res.message);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not reset password.'
      );
    } finally {
      setLoading(false);
    }
  };

  const isClaimingDefault =
    mode === 'login' &&
    bootstrap.needsAdminSetup &&
    companyCode.trim().toUpperCase() === 'MYHR';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Architectural Showcase */}
      <div className="relative lg:w-[50%] min-h-[260px] lg:min-h-screen bg-[#081116] overflow-hidden flex flex-col justify-between p-8 lg:p-12">
        <img
          src="/src/assets/images/company_campus_hero_1797263257079.jpg"
          alt="Company headquarters campus"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#081116] via-[#081116]/75 to-[#081116]/50" />

        <div className="relative z-10 flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToLanding}
            className="flex items-center gap-2 text-xs font-semibold text-slate-200 hover:text-teal-300 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to MyHR Home
          </button>
          <BrandLogo surface="badge" size="sm" />
        </div>

        <div className="relative z-10 max-w-xl mt-10 lg:mt-0">
          <p className="text-xs font-medium tracking-wide text-teal-400 mb-3">
            Multi-Company HR Workspace · Geofenced Attendance · Payroll
          </p>
          <h1
            className="font-display text-3xl lg:text-4xl font-bold text-white leading-tight tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            Isolated company portals built for everyday clarity.
          </h1>
          <p className="mt-4 text-sm text-slate-300 leading-relaxed max-w-lg">
            Sign in with your Company Code and Employee ID, or register a new
            company workspace with its own Admin console and 20–150m office
            premises perimeter.
          </p>

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-white/15 pt-6">
            <div>
              <p className="text-xs text-slate-400">Premises Circle</p>
              <p className="text-sm font-semibold text-white mt-1 tabular-nums">
                20m – 150m GPS Fence
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Salary Privacy</p>
              <p className="text-sm font-semibold text-white mt-1">
                Strict Role Isolation
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Monthly Exports</p>
              <p className="text-sm font-semibold text-white mt-1">
                Styled Excel & PDF Slips
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication / Registration Column */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white overflow-y-auto">
        <div className="w-full max-w-md">
          {/* Mode Switcher Tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setSuccessMsg('');
                onRefreshBootstrap?.();
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'login' || mode === 'forgot'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Company Portal Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                setSuccessMsg('');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register New Company
            </button>
          </div>

          {mode === 'register' ? (
            <div>
              <div className="mb-5">
                <p className="text-xs font-medium text-teal-700 mb-1">
                  New Organization Onboarding
                </p>
                <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
                  Create Company Workspace
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Sets up an isolated portal with Admin ID{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    ADMIN-001
                  </span>
                  .
                </p>
              </div>

              <form onSubmit={handleRegisterCompany} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Company Code
                    </label>
                    <input
                      type="text"
                      value={regCode}
                      onChange={(e) => setRegCode(e.target.value.toUpperCase())}
                      placeholder="ACME"
                      required
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Company Name
                    </label>
                    <input
                      type="text"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Acme Technologies Pvt Ltd"
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Admin Full Name
                    </label>
                    <div className="relative">
                      <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={regAdminName}
                        onChange={(e) => setRegAdminName(e.target.value)}
                        placeholder="Priya Sharma"
                        required
                        className="w-full pl-8 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Admin Email
                    </label>
                    <div className="relative">
                      <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        value={regAdminEmail}
                        onChange={(e) => setRegAdminEmail(e.target.value)}
                        placeholder="admin@acme.com"
                        required
                        className="w-full pl-8 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    HQ Office Name & GPS
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={regHq}
                      onChange={(e) => setRegHq(e.target.value)}
                      placeholder="Mumbai HQ — BKC"
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={handleCaptureOfficeGps}
                      className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-teal-600" />
                      Set GPS
                    </button>
                  </div>
                  {gpsStatus && (
                    <p className="text-xs text-slate-500 mt-1">{gpsStatus}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Office Address
                  </label>
                  <input
                    type="text"
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    placeholder="Tower B, Business Park"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Admin Password (for ADMIN-001)
                    </label>
                    <div className="relative">
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Min 8 chars (letters & numbers)"
                        minLength={8}
                        required
                        className="w-full pl-3 pr-9 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword((v) => !v)}
                        aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showRegPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Confirm Password
                    </label>
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      value={regPasswordConfirm}
                      onChange={(e) => setRegPasswordConfirm(e.target.value)}
                      placeholder="Re-enter password"
                      minLength={8}
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                {error && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading
                    ? 'Creating Company Portal...'
                    : 'Launch Company Workspace'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          ) : mode === 'forgot' ? (
            <div>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setForgotStep('request');
                  setError('');
                  setSuccessMsg('');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 mb-4 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Sign-In
              </button>

              <div className="mb-5">
                <p className="text-xs font-medium text-teal-700 mb-1">
                  Administrator Recovery · Admin Only
                </p>
                <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
                  Reset Admin Password
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Self-service password reset is restricted to active company{' '}
                  <strong className="text-slate-900">Administrators</strong>.
                  Employees and HR staff should contact their company Admin to
                  reset their password.
                </p>
              </div>

              {bootstrap.hasEnvAdminPasscode &&
                companyCode.trim().toUpperCase() === 'MYHR' && (
                  <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    The default <span className="font-mono font-semibold">MYHR</span>{' '}
                    Admin passcode is controlled by the server{' '}
                    <span className="font-mono">ADMIN_PASSCODE</span> secret.
                    Update it in server environment settings.
                  </div>
                )}

              {bootstrap.smtpConfigured === false && (
                <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                  Email verification (SMTP) is not configured on this server yet.
                  Add <span className="font-mono">SMTP_HOST</span>,{' '}
                  <span className="font-mono">SMTP_USER</span>, and{' '}
                  <span className="font-mono">SMTP_PASS</span> in server
                  environment secrets to receive 6-digit Admin reset codes by
                  email.
                </div>
              )}

              {forgotStep === 'request' ? (
                <form onSubmit={handleForgotRequest} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Company Workspace
                    </label>
                    <select
                      value={companyCode}
                      onChange={(e) => setCompanyCode(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      {bootstrap.companies.map((c) => (
                        <option key={c.id} value={c.companyCode}>
                          {c.companyCode} · {c.companyName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Administrator ID
                    </label>
                    <input
                      type="text"
                      value={forgotAdminId}
                      onChange={(e) => setForgotAdminId(e.target.value)}
                      placeholder="ADMIN-001"
                      required
                      className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Registered Admin Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        value={forgotAdminEmail}
                        onChange={(e) => setForgotAdminEmail(e.target.value)}
                        placeholder="admin@company.com"
                        required
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                  </div>

                  {error && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      {error}
                    </div>
                  )}
                  {successMsg && (
                    <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-800 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 px-4 bg-[#081116] hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {loading ? 'Sending Reset Code...' : 'Send 6-Digit Reset Code'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleForgotConfirm} className="space-y-4">
                  {successMsg && (
                    <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-800 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      6-Digit Verification Code
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={forgotCode}
                      onChange={(e) =>
                        setForgotCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="123456"
                      required
                      className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      New Admin Password
                    </label>
                    <div className="relative">
                      <input
                        type={showForgotPassword ? 'text' : 'password'}
                        value={forgotNewPassword}
                        onChange={(e) => setForgotNewPassword(e.target.value)}
                        placeholder="Min 8 chars (letters & numbers)"
                        minLength={8}
                        required
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowForgotPassword((v) => !v)}
                        aria-label={
                          showForgotPassword ? 'Hide password' : 'Show password'
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showForgotPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Confirm New Password
                    </label>
                    <input
                      type={showForgotPassword ? 'text' : 'password'}
                      value={forgotConfirmPassword}
                      onChange={(e) => setForgotConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      minLength={8}
                      required
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  {error && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      {error}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setForgotStep('request');
                        setError('');
                      }}
                      className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Resend
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="flex-1 py-2.5 px-4 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {loading ? 'Updating Password...' : 'Reset Admin Password'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : isClaimingDefault ? (
            <div>
              {bootstrap.companies.length > 1 && (
                <div className="mb-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Company Workspace
                  </label>
                  <select
                    value={companyCode}
                    onChange={(e) => {
                      setCompanyCode(e.target.value);
                      setError('');
                      setSuccessMsg('');
                    }}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {bootstrap.companies.map((c) => (
                      <option key={c.id} value={c.companyCode}>
                        {c.companyCode} · {c.companyName}
                        {c.companyCode.toUpperCase() === 'MYHR' &&
                        bootstrap.needsAdminSetup
                          ? ' (Setup Required)'
                          : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="mb-5">
                <p className="text-xs font-medium text-teal-700 mb-1">
                  First-Run Setup · Workspace MYHR
                </p>
                <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
                  Activate Default Workspace
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Set an Administrator password for{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    ADMIN-001
                  </span>{' '}
                  to activate the starter company portal.
                </p>
              </div>

              <form onSubmit={handleClaimAdmin} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Company Name
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      required
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Office Headquarters Name & GPS
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={headquartersName}
                      onChange={(e) => setHeadquartersName(e.target.value)}
                      className="flex-1 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={handleCaptureOfficeGps}
                      className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-teal-600" />
                      Set GPS
                    </button>
                  </div>
                  {gpsStatus && (
                    <p className="text-xs text-slate-500 mt-1">{gpsStatus}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Admin Password
                    </label>
                    <input
                      type="password"
                      value={setupPassword}
                      onChange={(e) => setSetupPassword(e.target.value)}
                      placeholder="Min 8 chars (letters & numbers)"
                      minLength={8}
                      required
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Confirm Password
                    </label>
                    <input
                      type="password"
                      value={setupConfirm}
                      onChange={(e) => setSetupConfirm(e.target.value)}
                      placeholder="Re-enter"
                      required
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyToStarterRoster}
                    onChange={(e) => setApplyToStarterRoster(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-teal-600 focus:ring-teal-600"
                  />
                  <span className="text-xs text-slate-600 leading-relaxed">
                    Also initialize starter colleagues (
                    <span className="font-mono text-slate-800">EMP-1001</span> to{' '}
                    <span className="font-mono text-slate-800">EMP-1004</span>)
                    with this password for previewing Employee and HR views.
                  </span>
                </label>

                {error && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading ? 'Activating Workspace...' : 'Claim Admin & Enter Portal'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          ) : (
            <div>
              <div className="mb-6">
                <p className="text-xs font-medium text-teal-700 mb-1">
                  Employee & Admin Portal Sign-In
                </p>
                <h2 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
                  Enter Your Company Portal
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Select your company workspace and sign in with your Employee ID.
                </p>
              </div>

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Company Workspace
                  </label>
                  <select
                    value={companyCode}
                    onChange={(e) => {
                      setCompanyCode(e.target.value);
                      setError('');
                      setSuccessMsg('');
                    }}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {bootstrap.companies.map((c) => (
                      <option key={c.id} value={c.companyCode}>
                        {c.companyCode} · {c.companyName}
                        {c.companyCode.toUpperCase() === 'MYHR' &&
                        bootstrap.needsAdminSetup
                          ? ' (Setup Required)'
                          : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Employee / Admin ID
                  </label>
                  <div className="relative">
                    <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={employeeCode}
                      onChange={(e) => setEmployeeCode(e.target.value)}
                      placeholder="e.g. EMP-1001 or ADMIN-001"
                      required
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotAdminId(
                          employeeCode.trim().toUpperCase() || 'ADMIN-001'
                        );
                        setForgotStep('request');
                        setError('');
                        setSuccessMsg('');
                        setMode('forgot');
                      }}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer whitespace-nowrap"
                    >
                      Forgot password? (Admin only)
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      required
                      className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {successMsg && (
                  <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-800 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{successMsg}</span>
                  </div>
                )}

                {error && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#081116] hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading ? 'Signing in...' : 'Enter Company Portal'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              {companyCode.toUpperCase() === 'MYHR' && (
                <div className="mt-6 pt-5 border-t border-slate-200">
                  <p className="text-xs font-medium text-slate-500 mb-2.5 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    Quick ID Select (Starter Workspace)
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { code: 'ADMIN-001', label: 'Admin Profile' },
                      { code: 'EMP-1001', label: 'Employee (Onsite)' },
                      { code: 'EMP-1003', label: 'HR Manager' },
                      { code: 'EMP-1004', label: 'Employee (WFH)' },
                    ].map((item) => (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => setEmployeeCode(item.code)}
                        className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                          employeeCode.toUpperCase() === item.code
                            ? 'border-teal-600 bg-teal-50/70 text-teal-950'
                            : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <span className="font-mono font-semibold block">
                          {item.code}
                        </span>
                        <span className="text-slate-500">{item.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <p className="mt-4 text-xs text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                Each company workspace is isolated; only Admin can reset IDs.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
