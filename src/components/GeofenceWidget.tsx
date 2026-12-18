import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Compass,
  Laptop,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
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
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [gpsSource, setGpsSource] = useState<'LIVE' | 'SIM_IN' | 'SIM_OUT' | 'NONE'>('NONE');
  const [gpsError, setGpsError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [showSimulator, setShowSimulator] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const detectLiveGps = () => {
    if (!navigator.geolocation) {
      setGpsError('Geolocation API unavailable in this browser.');
      return;
    }
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setGpsSource('LIVE');
      },
      () => {
        setGpsError(
          'Location permission denied or unavailable. Use GPS Test Controls below if previewing remotely.'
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

  const handleSimulateInside = () => {
    // ~10m offset north of office center
    setCoords({
      lat: Number((settings.latitude + 0.00009).toFixed(6)),
      lng: settings.longitude,
    });
    setGpsSource('SIM_IN');
    setGpsError('');
  };

  const handleSimulateOutside = () => {
    // ~145m offset northeast of office center
    setCoords({
      lat: Number((settings.latitude + 0.0011).toFixed(6)),
      lng: Number((settings.longitude + 0.0008).toFixed(6)),
    });
    setGpsSource('SIM_OUT');
    setGpsError('');
  };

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

  // Radar marker radial scale (clamped inside SVG)
  const ratio =
    distanceMeters !== null
      ? Math.min(1.45, distanceMeters / Math.max(settings.radiusMeters, 1))
      : 0;
  const markerRadiusPx = isWfhAllowedToday ? 0 : Math.round(ratio * 44);
  const markerX = 72 + markerRadiusPx * 0.78;
  const markerY = 72 - markerRadiusPx * 0.62;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        {/* Left: Live Clock + Status */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            <span>{dateFormatted}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Shift {user.shiftStartTime} – {user.shiftEndTime}
            </span>
            <span aria-hidden="true">·</span>
            <span>Late cutoff {settings.lateCutoffTime}</span>
          </div>

          <div className="mt-2 flex items-baseline gap-4">
            <span className="font-mono text-3xl sm:text-4xl font-semibold text-slate-900 tabular-nums tracking-tight">
              {timeFormatted}
            </span>
            {todayAttendance?.checkInTime && (
              <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md tabular-nums">
                In at {todayAttendance.checkInTime}
                {todayAttendance.checkOutTime
                  ? ` · Out at ${todayAttendance.checkOutTime}`
                  : ''}
              </span>
            )}
          </div>

          {/* Premises / WFH Status Message */}
          <div className="mt-4">
            {isWfhAllowedToday ? (
              <div className="flex items-start gap-3 p-3.5 rounded-lg bg-blue-50/70 border border-blue-200">
                <Laptop className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-blue-950">
                    WFH Mode Active — Geofence Check Disabled
                  </p>
                  <p className="text-xs text-blue-800 mt-0.5">
                    {user.isWfhExempt
                      ? 'Your profile is authorized for Work From Home. You can check in and out from any location.'
                      : 'You have an approved WFH request for today. Premises radius verification is waived.'}
                  </p>
                </div>
              </div>
            ) : isInsideFence ? (
              <div className="flex items-start gap-3 p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-emerald-950">
                    Inside Office Premises ({distanceMeters}m from{' '}
                    {settings.headquartersName})
                  </p>
                  <p className="text-xs text-emerald-800 mt-0.5 tabular-nums">
                    Within the {settings.radiusMeters}m attendance circle. Check-in
                    and check-out are unlocked.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-3 p-3.5 rounded-lg bg-amber-50/80 border border-amber-200">
                <ShieldAlert className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <p className="text-xs font-semibold text-amber-950">
                    {distanceMeters !== null
                      ? `Outside Office Premises (${distanceMeters}m away · Limit ${settings.radiusMeters}m)`
                      : 'Location Verification Required'}
                  </p>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Check-in and check-out are disabled outside the{' '}
                    {settings.radiusMeters}m company circle. Working remotely?{' '}
                    <button
                      type="button"
                      onClick={onOpenWfhTab}
                      className="underline font-medium text-amber-950 hover:text-blue-700 cursor-pointer"
                    >
                      Raise a WFH request
                    </button>
                    .
                  </p>
                </div>
              </div>
            )}

            {gpsError && !isWfhAllowedToday && (
              <p className="mt-2 text-xs text-slate-500">{gpsError}</p>
            )}
          </div>

          {/* Primary Punch Controls */}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {!hasCheckedIn ? (
              <button
                type="button"
                onClick={handleCheckIn}
                disabled={actionLoading || !isInsideFence}
                className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                <LogIn className="w-4 h-4" />
                {actionLoading ? 'Recording...' : 'Web Check-In'}
              </button>
            ) : !hasCheckedOut ? (
              <button
                type="button"
                onClick={handleCheckOut}
                disabled={actionLoading || !isInsideFence}
                className="px-5 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                <LogOut className="w-4 h-4" />
                {actionLoading ? 'Recording...' : 'Web Check-Out'}
              </button>
            ) : (
              <div className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Shift Completed · {todayAttendance?.workHours} hrs logged
              </div>
            )}

            {!isWfhAllowedToday && (
              <>
                <button
                  type="button"
                  onClick={detectLiveGps}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5 text-blue-600" />
                  Refresh GPS
                </button>
                <button
                  type="button"
                  onClick={() => setShowSimulator((s) => !s)}
                  className="px-3 py-2.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {showSimulator ? 'Hide GPS Test' : 'GPS Test Helper'}
                </button>
              </>
            )}
          </div>

          {showSimulator && !isWfhAllowedToday && (
            <div className="mt-3 p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-600">
                Preview coordinates (server still validates exact Haversine distance):
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSimulateInside}
                  className={`px-2.5 py-1.5 rounded text-xs font-medium border cursor-pointer ${
                    gpsSource === 'SIM_IN'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Inside Circle (~10m)
                </button>
                <button
                  type="button"
                  onClick={handleSimulateOutside}
                  className={`px-2.5 py-1.5 rounded text-xs font-medium border cursor-pointer ${
                    gpsSource === 'SIM_OUT'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Outside Circle (~145m)
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <div
              className={`mt-3 p-2.5 rounded-lg text-xs font-medium border ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </div>

        {/* Right: Custom SVG Premises Geofence Radar */}
        <div className="lg:w-64 shrink-0 flex items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
          <svg
            width="144"
            height="144"
            viewBox="0 0 144 144"
            className="shrink-0"
            aria-label="Office geofence perimeter diagram"
          >
            <rect width="144" height="144" rx="12" fill="#FFFFFF" />
            {/* Outer reference ring */}
            <circle
              cx="72"
              cy="72"
              r="60"
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            {/* Allowed 20-150m Geofence Zone */}
            <circle
              cx="72"
              cy="72"
              r="44"
              fill={isWfhAllowedToday ? '#EFF6FF' : isInsideFence ? '#ECFDF5' : '#FEF2F2'}
              stroke={isWfhAllowedToday ? '#3B82F6' : isInsideFence ? '#10B981' : '#EF4444'}
              strokeWidth="1.5"
            />
            {/* HQ center */}
            <circle cx="72" cy="72" r="5" fill="#0F172A" />
            {/* Employee Position Marker */}
            {!isWfhAllowedToday && coords && (
              <g>
                <line
                  x1="72"
                  y1="72"
                  x2={markerX}
                  y2={markerY}
                  stroke="#64748B"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
                <circle
                  cx={markerX}
                  cy={markerY}
                  r="5.5"
                  fill={isInsideFence ? '#059669' : '#DC2626'}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
              </g>
            )}
          </svg>

          <div className="min-w-0">
            <div className="flex items-center gap-1 text-xs font-semibold text-slate-900">
              <Compass className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Premises Fence</span>
            </div>
            <p className="text-lg font-mono font-bold text-slate-900 mt-1 tabular-nums">
              {isWfhAllowedToday ? 'WFH' : `${settings.radiusMeters}m`}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 leading-snug">
              {isWfhAllowedToday
                ? 'Geofence waived'
                : distanceMeters !== null
                ? `You: ${distanceMeters}m`
                : 'Awaiting GPS'}
            </p>
            <div className="mt-2 flex items-center gap-1 text-[11px] text-slate-500">
              <MapPin className="w-3 h-3 shrink-0" />
              <span className="truncate">{settings.headquartersName}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
