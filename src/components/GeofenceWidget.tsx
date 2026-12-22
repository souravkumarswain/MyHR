import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  Crosshair,
  Laptop,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  Radar,
  ShieldAlert,
} from 'lucide-react';
import type {
  AttendanceRecord,
  OfficeSettings,
  PrivateEmployee,
} from '../types';
import { apiFetch, haversineClientMeters } from '../lib/api';

interface GeofenceWidgetProps {
  token: string;
  user: PrivateEmployee;
  settings: OfficeSettings;
  todayAttendance: AttendanceRecord | null;
  isWfhAllowedToday: boolean;
  onUpdated: () => void;
  onOpenWfhTab: () => void;
}

function parseMinutes(hhmm?: string | null): number | null {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function formatDurationSeconds(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

function getCardinalBearing(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): { degrees: number; cardinal: string; screenAngleRad: number } {
  const dLat = toLat - fromLat;
  const dLng = (toLng - fromLng) * Math.cos((fromLat * Math.PI) / 180);
  if (Math.abs(dLat) < 1e-10 && Math.abs(dLng) < 1e-10) {
    return { degrees: 0, cardinal: 'HQ', screenAngleRad: -Math.PI / 4 };
  }
  const bearingRad = Math.atan2(dLng, dLat);
  const degrees = Math.round(((bearingRad * 180) / Math.PI + 360) % 360);
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = dirs[Math.round(degrees / 45) % 8];
  const screenAngleRad = Math.atan2(-dLat, dLng);
  return { degrees, cardinal, screenAngleRad };
}

export const GeofenceWidget: React.FC<GeofenceWidgetProps> = ({
  token,
  user,
  settings,
  todayAttendance,
  isWfhAllowedToday,
  onUpdated,
  onOpenWfhTab,
}) => {
  const [now, setNow] = useState(new Date());
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [radarMode, setRadarMode] = useState<'radar' | 'telemetry'>('radar');
  const [inspectRing, setInspectRing] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const detectLiveGps = () => {
    if (!navigator.geolocation) {
      setGpsError('Location services are unavailable in this browser.');
      return;
    }
    setGpsError('');
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setLocatingGps(false);
      },
      () => {
        setLocatingGps(false);
        setGpsError(
          'Location permission is blocked or unavailable. Allow location access in your browser and tap Refresh GPS.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  useEffect(() => {
    if (!isWfhAllowedToday) {
      detectLiveGps();
    }
  }, [isWfhAllowedToday]);

  const distanceMeters =
    coords && !isWfhAllowedToday
      ? haversineClientMeters(
          coords.lat,
          coords.lng,
          settings.latitude,
          settings.longitude
        )
      : null;

  const isInsideFence =
    isWfhAllowedToday ||
    (distanceMeters !== null && distanceMeters <= settings.radiusMeters);

  const hasCheckedIn = Boolean(todayAttendance?.checkInTime);
  const hasCheckedOut = Boolean(todayAttendance?.checkOutTime);

  const handleCheckIn = async () => {
    setFeedback(null);
    setActionLoading(true);
    try {
      const res = await apiFetch<{ message: string }>(
        '/api/attendance/check-in',
        token,
        {
          method: 'POST',
          body: JSON.stringify(
            isWfhAllowedToday
              ? {}
              : { latitude: coords?.lat, longitude: coords?.lng }
          ),
        }
      );
      setFeedback({ type: 'success', text: res.message });
      onUpdated();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Check-in failed.',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckOut = async () => {
    setFeedback(null);
    setActionLoading(true);
    try {
      const res = await apiFetch<{ message: string }>(
        '/api/attendance/check-out',
        token,
        {
          method: 'POST',
          body: JSON.stringify(
            isWfhAllowedToday
              ? {}
              : { latitude: coords?.lat, longitude: coords?.lng }
          ),
        }
      );
      setFeedback({ type: 'success', text: res.message });
      onUpdated();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Check-out failed.',
      });
    } finally {
      setActionLoading(false);
    }
  };

  const timeFormatted = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
  const dateFormatted = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  // Shift timing & live elapsed timer calculations
  const shiftMetrics = useMemo(() => {
    const startMin = parseMinutes(user.shiftStartTime) ?? 570;
    const endMin = parseMinutes(user.shiftEndTime) ?? 1110;
    const targetShiftSecs = Math.max(3600, (endMin - startMin) * 60);
    const nowSecsToday =
      now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();

    const checkInMin = parseMinutes(todayAttendance?.checkInTime);
    const checkOutMin = parseMinutes(todayAttendance?.checkOutTime);

    let elapsedSecs = 0;
    if (checkInMin !== null && checkOutMin !== null) {
      elapsedSecs = Math.max(0, (checkOutMin - checkInMin) * 60);
    } else if (checkInMin !== null) {
      elapsedSecs = Math.max(0, nowSecsToday - checkInMin * 60);
    }

    const progressPct =
      checkInMin !== null
        ? Math.min(100, Math.round((elapsedSecs / targetShiftSecs) * 100))
        : 0;

    return { elapsedSecs, progressPct };
  }, [now, todayAttendance, user.shiftStartTime, user.shiftEndTime]);

  // Real spatial radar geometry (center 110,110; allowed ring r=66; outer ring r=96)
  const bearingInfo = useMemo(() => {
    if (!coords || isWfhAllowedToday) {
      return { degrees: 0, cardinal: 'HQ', screenAngleRad: -Math.PI / 4 };
    }
    return getCardinalBearing(
      settings.latitude,
      settings.longitude,
      coords.lat,
      coords.lng
    );
  }, [coords, isWfhAllowedToday, settings.latitude, settings.longitude]);

  const maxRadius = Math.max(settings.radiusMeters, 1);
  const fenceRatio =
    distanceMeters !== null ? distanceMeters / maxRadius : 0;
  const markerRadiusPx = isWfhAllowedToday
    ? 0
    : fenceRatio <= 1
    ? Math.round(fenceRatio * 66)
    : Math.round(Math.min(96, 66 + Math.min(1, (fenceRatio - 1) / 2) * 30));

  const markerX = 110 + markerRadiusPx * Math.cos(bearingInfo.screenAngleRad);
  const markerY = 110 + markerRadiusPx * Math.sin(bearingInfo.screenAngleRad);

  const tone = isWfhAllowedToday
    ? {
        ringStroke: '#38BDF8',
        ringFill: 'rgba(56, 189, 248, 0.10)',
        markerFill: '#38BDF8',
        statusText: 'text-sky-300',
        bannerBg: 'bg-sky-500/10 border-sky-400/30',
        label: 'WFH Authorized',
      }
    : isInsideFence
    ? {
        ringStroke: '#14B8A6',
        ringFill: 'rgba(20, 184, 166, 0.12)',
        markerFill: '#2DD4BF',
        statusText: 'text-teal-300',
        bannerBg: 'bg-teal-500/10 border-teal-400/30',
        label: 'Inside Premises',
      }
    : {
        ringStroke: '#F59E0B',
        ringFill: 'rgba(245, 158, 11, 0.08)',
        markerFill: '#FBBF24',
        statusText: 'text-amber-300',
        bannerBg: 'bg-amber-500/10 border-amber-400/30',
        label: distanceMeters !== null ? 'Outside Circle' : 'Awaiting GPS',
      };

  const fenceLoadPct =
    distanceMeters !== null
      ? Math.min(100, Math.round((distanceMeters / maxRadius) * 100))
      : 0;

  return (
    <section
      aria-label="Web Check-In and Premises Geofence"
      className="relative overflow-hidden rounded-2xl bg-[#081116] text-white border border-slate-800"
    >
      {/* Subtle atmospheric coordinate backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_20%,rgba(20,184,166,0.16),transparent_48%),radial-gradient(circle_at_15%_90%,rgba(14,116,144,0.14),transparent_45%)]"
      />

      <div className="relative p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        {/* Left: Digital Chronometer, Status & Action Controls */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-5 min-w-0">
          <div>
            {/* Clean unboxed metadata strip */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
              <Clock className="w-3.5 h-3.5 text-teal-400 shrink-0" />
              <span className="text-slate-200 font-medium">{dateFormatted}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Shift {user.shiftStartTime} – {user.shiftEndTime}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Cutoff {settings.lateCutoffTime}
              </span>
            </div>

            {/* Live Clock + Elapsed Session */}
            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-4">
              <div className="min-w-0">
                <p className="font-mono text-3xl sm:text-5xl font-bold tracking-tight text-white tabular-nums">
                  {timeFormatted}
                </p>
              </div>

              {hasCheckedIn && (
                <div className="text-left sm:text-right">
                  <p className="text-[11px] text-slate-400">
                    {hasCheckedOut ? 'Completed Shift' : 'Active Session'}
                  </p>
                  <p className="font-mono text-base sm:text-lg font-semibold text-teal-300 tabular-nums">
                    {formatDurationSeconds(shiftMetrics.elapsedSecs)}
                  </p>
                </div>
              )}
            </div>

            {/* Shift Progress Bar (renders once checked in) */}
            {hasCheckedIn && (
              <div className="mt-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                  <span>
                    In {todayAttendance?.checkInTime}
                    {todayAttendance?.checkOutTime
                      ? ` · Out ${todayAttendance.checkOutTime}`
                      : ''}
                  </span>
                  <span>{shiftMetrics.progressPct}% of shift</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
                  <div
                    className="h-full w-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-400 transition-transform duration-300 origin-left"
                    style={{
                      transform: `scaleX(${Math.max(0, Math.min(1, shiftMetrics.progressPct / 100))})`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Spatial Status Banner */}
          <div className={`rounded-xl border p-4 transition-colors ${tone.bannerBg}`}>
            <div className="flex items-start gap-3">
              {isWfhAllowedToday ? (
                <Laptop className="w-4 h-4 text-sky-300 mt-0.5 shrink-0" />
              ) : isInsideFence ? (
                <CheckCircle2 className="w-4 h-4 text-teal-300 mt-0.5 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-amber-300 mt-0.5 shrink-0" />
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs sm:text-sm font-semibold text-white">
                    {isWfhAllowedToday
                      ? 'Work From Home Mode Active'
                      : isInsideFence
                      ? `Verified Inside Premises · ${distanceMeters}m from HQ`
                      : distanceMeters !== null
                      ? `Outside Office Circle · ${distanceMeters}m away (Max ${settings.radiusMeters}m)`
                      : 'Premises Location Verification Needed'}
                  </p>
                  {!isWfhAllowedToday && distanceMeters !== null && (
                    <span className={`font-mono text-[11px] font-semibold tabular-nums ${tone.statusText}`}>
                      {bearingInfo.cardinal} {bearingInfo.degrees}°
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  {isWfhAllowedToday ? (
                    user.isWfhExempt
                      ? 'Your profile has permanent WFH authorization. Check-in and check-out are unlocked from anywhere.'
                      : 'Approved WFH request active for today. Premises circle verification is waived.'
                  ) : isInsideFence ? (
                    `Within the ${settings.radiusMeters}m attendance radius of ${settings.headquartersName}. Ready for instant punch.`
                  ) : (
                    <>
                      Move within {settings.radiusMeters}m of {settings.headquartersName} to unlock Web Check-In. Working remotely?{' '}
                      <button
                        type="button"
                        onClick={onOpenWfhTab}
                        className="underline font-semibold text-amber-200 hover:text-white cursor-pointer"
                      >
                        Request WFH approval
                      </button>
                      .
                    </>
                  )}
                </p>
              </div>
            </div>

            {gpsError && !isWfhAllowedToday && (
              <p className="mt-2.5 pt-2 border-t border-slate-800/80 text-xs text-slate-300">
                {gpsError}
              </p>
            )}
          </div>

          {/* Primary Interactive Punch Bar */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              {!hasCheckedIn ? (
                <button
                  type="button"
                  onClick={handleCheckIn}
                  disabled={actionLoading || !isInsideFence}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-teal-500 hover:bg-teal-400 active:scale-[0.98] disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-sm font-bold transition-all inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed shadow-lg shadow-teal-500/20 disabled:shadow-none"
                >
                  <LogIn className="w-4 h-4 shrink-0" />
                  <span>{actionLoading ? 'Recording Check-In...' : 'Web Check-In'}</span>
                  {!actionLoading && isInsideFence && (
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  )}
                </button>
              ) : !hasCheckedOut ? (
                <button
                  type="button"
                  onClick={handleCheckOut}
                  disabled={actionLoading || !isInsideFence}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.98] disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-sm font-bold transition-all inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>{actionLoading ? 'Recording Check-Out...' : 'Web Check-Out'}</span>
                </button>
              ) : (
                <div className="min-h-[48px] px-5 py-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="tabular-nums">
                    Shift Completed · {todayAttendance?.workHours} hrs logged
                  </span>
                </div>
              )}

              {!isWfhAllowedToday && (
                <button
                  type="button"
                  onClick={detectLiveGps}
                  disabled={locatingGps}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-900/90 hover:bg-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <Navigation
                    className={`w-3.5 h-3.5 text-teal-400 ${
                      locatingGps ? 'animate-spin' : ''
                    }`}
                  />
                  <span>{locatingGps ? 'Locating...' : 'Refresh GPS'}</span>
                </button>
              )}
            </div>

            {feedback && (
              <div
                className={`p-3 rounded-xl text-xs font-medium border ${
                  feedback.type === 'success'
                    ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                    : 'bg-red-500/15 border-red-400/30 text-red-200'
                }`}
              >
                {feedback.text}
              </div>
            )}
          </div>
        </div>

        {/* Right: Interactive Spatial Geofence Radar & Telemetry */}
        <div className="lg:col-span-5 rounded-xl bg-slate-900/70 border border-slate-800 p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0">
          {/* Interactive Mode Switcher */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Compass className="w-4 h-4 text-teal-400 shrink-0" />
              <span className="text-xs font-semibold text-white truncate">
                Spatial Perimeter
              </span>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800 shrink-0">
              <button
                type="button"
                onClick={() => setRadarMode('radar')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                  radarMode === 'radar'
                    ? 'bg-teal-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Radar className="w-3 h-3" />
                Radar
              </button>
              <button
                type="button"
                onClick={() => setRadarMode('telemetry')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                  radarMode === 'telemetry'
                    ? 'bg-teal-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Crosshair className="w-3 h-3" />
                Details
              </button>
            </div>
          </div>

          {radarMode === 'radar' ? (
            <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4">
              <button
                type="button"
                onClick={() => setInspectRing((v) => !v)}
                className="relative max-w-full shrink-0 rounded-xl bg-slate-950/90 border border-slate-800 p-2 hover:border-teal-500/50 transition-colors cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
                title="Click radar to toggle threshold rings"
                aria-label="Interactive premises radar diagram"
              >
                <svg className="w-40 h-40 sm:w-[176px] sm:h-[176px] max-w-full" viewBox="0 0 220 220">
                  <defs>
                    <linearGradient id="sweepGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor={tone.ringStroke} stopOpacity="0" />
                      <stop offset="100%" stopColor={tone.ringStroke} stopOpacity="0.32" />
                    </linearGradient>
                  </defs>

                  {/* Polar Crosshairs */}
                  <line x1="110" y1="14" x2="110" y2="206" stroke="#1E293B" strokeWidth="1" />
                  <line x1="14" y1="110" x2="206" y2="110" stroke="#1E293B" strokeWidth="1" />

                  {/* Outer Scanning Ring */}
                  <circle
                    cx="110"
                    cy="110"
                    r="96"
                    fill="none"
                    stroke="#1E293B"
                    strokeWidth="1"
                    strokeDasharray="4 4"
                  />

                  {/* Intermediate Threshold Ring (50% radius) */}
                  <circle
                    cx="110"
                    cy="110"
                    r="33"
                    fill="none"
                    stroke={inspectRing ? tone.ringStroke : '#1E293B'}
                    strokeOpacity={inspectRing ? 0.5 : 1}
                    strokeWidth="1"
                    strokeDasharray="2 3"
                  />

                  {/* Allowed Geofence Boundary (100% radius) */}
                  <circle
                    cx="110"
                    cy="110"
                    r="66"
                    fill={tone.ringFill}
                    stroke={tone.ringStroke}
                    strokeWidth="1.75"
                  />

                  {/* Rotating Radar Sweep Wedge */}
                  <g className="radar-sweep-arm">
                    <path
                      d="M110,110 L110,44 A66,66 0 0,1 167,77 Z"
                      fill="url(#sweepGrad)"
                    />
                    <line
                      x1="110"
                      y1="110"
                      x2="110"
                      y2="44"
                      stroke={tone.ringStroke}
                      strokeOpacity="0.55"
                      strokeWidth="1.2"
                    />
                  </g>

                  {/* Cardinal Compass Labels */}
                  <text x="110" y="12" textAnchor="middle" fill="#64748B" fontSize="9" fontFamily="monospace">
                    N
                  </text>
                  <text x="212" y="113" textAnchor="middle" fill="#64748B" fontSize="9" fontFamily="monospace">
                    E
                  </text>
                  <text x="110" y="216" textAnchor="middle" fill="#64748B" fontSize="9" fontFamily="monospace">
                    S
                  </text>
                  <text x="8" y="113" textAnchor="middle" fill="#64748B" fontSize="9" fontFamily="monospace">
                    W
                  </text>

                  {/* HQ Center Beacon */}
                  <circle cx="110" cy="110" r="8" fill={tone.ringStroke} fillOpacity="0.22" />
                  <circle cx="110" cy="110" r="4" fill="#FFFFFF" />

                  {/* Employee Position Vector & Marker */}
                  {!isWfhAllowedToday && coords && (
                    <g>
                      <line
                        x1="110"
                        y1="110"
                        x2={markerX}
                        y2={markerY}
                        stroke={tone.markerFill}
                        strokeWidth="1.25"
                        strokeDasharray="3 3"
                      />
                      <circle
                        cx={markerX}
                        cy={markerY}
                        r="9"
                        fill={tone.markerFill}
                        fillOpacity="0.25"
                      />
                      <circle
                        cx={markerX}
                        cy={markerY}
                        r="5"
                        fill={tone.markerFill}
                        stroke="#081116"
                        strokeWidth="2"
                      />
                    </g>
                  )}
                </svg>
                {inspectRing && (
                  <span className="block text-center text-[10px] font-mono text-teal-300 pb-0.5">
                    Inner {Math.round(settings.radiusMeters / 2)}m · Outer {settings.radiusMeters}m
                  </span>
                )}
              </button>

              <div className="w-full min-w-0 space-y-3">
                <div>
                  <p className="text-[11px] text-slate-400">Allowed Circle</p>
                  <p className="font-mono text-2xl font-bold text-white tabular-nums mt-0.5">
                    {isWfhAllowedToday ? 'WFH Waived' : `${settings.radiusMeters}m`}
                  </p>
                </div>

                {!isWfhAllowedToday && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-slate-400">Distance</span>
                      <span className={`font-semibold ${tone.statusText}`}>
                        {distanceMeters !== null ? `${distanceMeters}m` : 'Scanning'}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isInsideFence ? 'bg-teal-400' : 'bg-amber-400'
                        }`}
                        style={{ width: `${distanceMeters !== null ? fenceLoadPct : 0}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-800 flex items-center gap-1.5 text-xs text-slate-300">
                  <MapPin className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                  <span className="truncate">{settings.headquartersName}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                  <p className="text-[11px] text-slate-400">HQ Coordinates</p>
                  <p className="font-mono text-slate-100 font-semibold mt-1 tabular-nums truncate">
                    {settings.latitude.toFixed(5)}, {settings.longitude.toFixed(5)}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                  <p className="text-[11px] text-slate-400">Your GPS Lock</p>
                  <p className="font-mono text-slate-100 font-semibold mt-1 tabular-nums truncate">
                    {coords
                      ? `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
                      : 'Not acquired'}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                  <p className="text-[11px] text-slate-400">Perimeter Limit</p>
                  <p className="font-mono text-white font-bold mt-1 tabular-nums">
                    {isWfhAllowedToday ? 'Waived (WFH)' : `${settings.radiusMeters} meters`}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800">
                  <p className="text-[11px] text-slate-400">Source &amp; Bearing</p>
                  <p className={`font-mono font-semibold mt-1 tabular-nums ${tone.statusText}`}>
                    {isWfhAllowedToday
                      ? 'WFH Exemption'
                      : coords
                      ? `Live · ${bearingInfo.cardinal} ${bearingInfo.degrees}°`
                      : 'Pending'}
                  </p>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                <span className="text-slate-400 truncate">{settings.address}</span>
                <span className={`font-mono font-semibold shrink-0 ${tone.statusText}`}>
                  {tone.label}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
