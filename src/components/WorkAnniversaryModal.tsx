import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Calendar, PartyPopper, Sparkles, X } from 'lucide-react';
import type { OfficeSettings, PrivateEmployee } from '../types';
import { EmployeeAvatar } from './EmployeeAvatar';

export interface WorkAnniversaryInfo {
  isAnniversaryToday: boolean;
  years: number;
  ordinal: string;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function getWorkAnniversaryInfo(
  joiningDate?: string
): WorkAnniversaryInfo {
  if (!joiningDate || !/^\d{4}-\d{2}-\d{2}$/.test(joiningDate.trim())) {
    return { isAnniversaryToday: false, years: 0, ordinal: '' };
  }
  const [joinYear, joinMonth, joinDay] = joiningDate
    .trim()
    .split('-')
    .map(Number);
  const now = new Date();
  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth() + 1;
  const todayDay = now.getDate();

  const years = todayYear - joinYear;
  if (years < 1) {
    return { isAnniversaryToday: false, years: 0, ordinal: '' };
  }

  const exactMatch = todayMonth === joinMonth && todayDay === joinDay;
  const leapYearMatch =
    joinMonth === 2 &&
    joinDay === 29 &&
    !isLeapYear(todayYear) &&
    todayMonth === 2 &&
    todayDay === 28;

  if (!exactMatch && !leapYearMatch) {
    return { isAnniversaryToday: false, years, ordinal: formatOrdinal(years) };
  }

  return {
    isAnniversaryToday: true,
    years,
    ordinal: formatOrdinal(years),
  };
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rotation: number;
  vRot: number;
  oscillation: number;
  shape: 'rect' | 'circle' | 'ribbon';
  alpha: number;
}

const CONFETTI_COLORS = [
  '#0D9488', // teal-600
  '#14B8A6', // teal-500
  '#F59E0B', // amber-500
  '#FBBF24', // amber-400
  '#F43F5E', // rose-500
  '#6366F1', // indigo-500
  '#10B981', // emerald-500
  '#38BDF8', // sky-400
];

interface WorkAnniversaryModalProps {
  user: PrivateEmployee;
  settings: OfficeSettings;
  years: number;
  ordinal: string;
  onClose: () => void;
}

export const WorkAnniversaryModal: React.FC<WorkAnniversaryModalProps> = ({
  user,
  settings,
  years,
  ordinal,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [burstSeed, setBurstSeed] = useState(0);

  const triggerBurst = useCallback(() => {
    setBurstSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const makePiece = (fromTopBurst: boolean): ConfettiPiece => {
      const shapes: ConfettiPiece['shape'][] = ['rect', 'circle', 'ribbon'];
      const w = 6 + Math.random() * 8;
      return {
        x: Math.random() * canvas.width,
        y: fromTopBurst
          ? -20 - Math.random() * canvas.height * 0.45
          : -15 - Math.random() * 40,
        vx: (Math.random() - 0.5) * 4.2,
        vy: 2.2 + Math.random() * 3.8,
        w,
        h: w * (0.45 + Math.random() * 0.8),
        color:
          CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.16,
        oscillation: Math.random() * Math.PI * 2,
        shape: shapes[Math.floor(Math.random() * shapes.length)],
        alpha: 0.95,
      };
    };

    const pieces: ConfettiPiece[] = Array.from({ length: 150 }, () =>
      makePiece(true)
    );
    const startTime = performance.now();
    const showerDurationMs = 5500;

    const render = (now: number) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Keep showering fresh confetti for the first ~5.5 seconds
      if (elapsed < showerDurationMs && pieces.length < 220 && Math.random() < 0.45) {
        pieces.push(makePiece(false));
      }

      for (let i = pieces.length - 1; i >= 0; i--) {
        const p = pieces[i];
        p.oscillation += 0.05;
        p.x += p.vx + Math.sin(p.oscillation) * 0.9;
        p.y += p.vy;
        p.vy = Math.min(p.vy + 0.035, 6.2);
        p.rotation += p.vRot;

        if (elapsed > showerDurationMs) {
          p.alpha = Math.max(0, p.alpha - 0.008);
        }

        if (p.y > canvas.height + 40 || p.alpha <= 0) {
          if (elapsed < showerDurationMs) {
            pieces[i] = makePiece(false);
          } else {
            pieces.splice(i, 1);
          }
          continue;
        }

        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.w * 0.45, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'ribbon') {
          ctx.fillRect(-p.w * 0.25, -p.h * 1.1, p.w * 0.5, p.h * 2.2);
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }

      if (pieces.length > 0 || elapsed < showerDurationMs) {
        animId = requestAnimationFrame(render);
      }
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [burstSeed]);

  const firstName = user.fullName.trim().split(' ')[0] || user.fullName;

  return (
    <>
      {/* Full-viewport Confetti Shower Canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-[70]"
      />

      {/* Happy Anniversary Popup Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="work-anniversary-title"
        className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      >
        <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl">
          {/* Top Celebratory Hero Banner */}
          <div className="relative bg-gradient-to-br from-teal-700 via-teal-600 to-emerald-600 px-6 pt-8 pb-10 text-center text-white">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close anniversary popup"
              className="absolute right-4 top-4 p-1.5 rounded-lg text-teal-100 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-[11px] font-semibold tracking-wide uppercase mb-4">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>{ordinal} Work Anniversary</span>
            </div>

            <div className="relative mx-auto w-20 h-20">
              <EmployeeAvatar
                avatarUrl={user.avatarUrl}
                gender={user.gender}
                name={user.fullName}
                className="w-20 h-20 rounded-full border-4 border-white/90 shadow-lg"
              />
              <span className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-amber-400 text-slate-900 border-2 border-white flex items-center justify-center shadow">
                <Award className="w-4 h-4" />
              </span>
            </div>
          </div>

          {/* Celebration Body */}
          <div className="px-6 py-6 text-center space-y-5">
            <div>
              <h2
                id="work-anniversary-title"
                className="font-display text-2xl font-bold text-slate-900 tracking-tight"
              >
                Happy {ordinal} Work Anniversary, {firstName}!
              </h2>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                Congratulations on completing{' '}
                <span className="font-semibold text-teal-700">
                  {years} {years === 1 ? 'year' : 'years'}
                </span>{' '}
                with{' '}
                <span className="font-semibold text-slate-900">
                  {settings.companyName}
                </span>
                . Thank you for your dedication, impact, and contributions to the team!
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-left text-xs">
              <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-100">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-teal-700">
                  Milestone
                </p>
                <p className="font-display text-base font-bold text-slate-900 mt-0.5">
                  {years} {years === 1 ? 'Year' : 'Years'}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  Actual DOJ
                </p>
                <p className="font-mono text-xs font-bold text-slate-900 mt-1">
                  {user.joiningDate}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Department
                </p>
                <p className="text-xs font-semibold text-slate-900 mt-1 truncate">
                  {user.department}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={triggerBurst}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <PartyPopper className="w-4 h-4" />
                Shower Confetti Again
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                Thank You &amp; Continue
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
