'use client';

import React from 'react';

export function inferEntityType(text = '', explicit = ''): string {
  const raw = `${explicit} ${text}`.toLowerCase();
  if (/doctor|stethoscope|physician|clinic|medical|nurse|surgeon/.test(raw)) return 'doctor';
  if (/hospital|patient|health|heartbeat|ecg/.test(raw)) return 'hospital';
  if (/database|dbms|sql|table|schema|record|storage|disk|b\+/.test(raw)) return 'database';
  if (/network|internet|router|packet|tcp|http|cloud|server/.test(raw)) return 'network';
  if (/transformer|magnet|flux|coil|circuit|voltage|current|motor|electric/.test(raw)) return 'electric';
  if (/plant|leaf|photosynthesis|chloroplast|sun|bio|tree|cell/.test(raw)) return 'plant';
  if (/cpu|chip|processor|memory|array|algorithm|binary|code|os/.test(raw)) return 'cpu';
  if (/security|lock|encrypt|auth|key|shield|hash/.test(raw)) return 'security';
  if (/book|student|exam|study|syllabus|library|read/.test(raw)) return 'book';
  return 'gear';
}

export function AnimatedRealWorldEntity({
  entityType,
  text,
  active = false,
}: {
  entityType?: string;
  text?: string;
  active?: boolean;
}) {
  const kind = inferEntityType(text, entityType);
  const wrapClass = `w-16 h-16 sm:w-20 sm:h-20 mx-auto transition-transform duration-500 ${
    active ? 'scale-110 drop-shadow-[0_0_12px_rgba(249,115,22,0.55)]' : 'opacity-90'
  }`;

  if (kind === 'doctor') {
    return (
      <svg viewBox="0 0 96 96" className={wrapClass} aria-label="Doctor with stethoscope">
        {/* Head & Hair */}
        <circle cx="48" cy="24" r="12" fill="#fde68a" />
        <path d="M36 22 C36 12, 60 12, 60 22" fill="#1e293b" />
        {/* Eyes & Smile */}
        <circle cx="44" cy="24" r="1.6" fill="#0f172a" />
        <circle cx="52" cy="24" r="1.6" fill="#0f172a" />
        <path d="M44 29 Q48 32 52 29" stroke="#0f172a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        {/* White Coat */}
        <path d="M26 76 C26 50, 70 50, 70 76 Z" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
        <path d="M42 50 L48 64 L54 50" fill="#38bdf8" />
        {/* Animated Stethoscope */}
        <path
          d="M36 44 C32 58, 64 58, 60 44"
          stroke="#f97316"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
        <line x1="48" y1="56" x2="58" y2="66" stroke="#f97316" strokeWidth="2.5" />
        <circle cx="60" cy="68" r="5" fill="#cbd5e1" stroke="#f97316" strokeWidth="2" className={active ? 'animate-pulse' : ''} />
        {/* Red Cross Badge */}
        <rect x="33" y="61" width="8" height="3" rx="1" fill="#ef4444" />
        <rect x="35.5" y="58.5" width="3" height="8" rx="1" fill="#ef4444" />
      </svg>
    );
  }

  if (kind === 'hospital') {
    return (
      <svg viewBox="0 0 96 96" className={wrapClass} aria-label="Hospital and ECG">
        <rect x="20" y="24" width="56" height="54" rx="6" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="2" />
        <rect x="44" y="31" width="8" height="18" rx="1.5" fill="#ef4444" className={active ? 'animate-pulse' : ''} />
        <rect x="39" y="36" width="18" height="8" rx="1.5" fill="#ef4444" className={active ? 'animate-pulse' : ''} />
        <path
          d="M24 64 L36 64 L41 55 L46 72 L52 58 L57 64 L72 64"
          stroke="#10b981"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (kind === 'database') {
    return (
      <svg viewBox="0 0 96 96" className={wrapClass} aria-label="Database cylinder">
        <ellipse cx="48" cy="24" rx="26" ry="9" fill="#38bdf8" />
        <path d="M22 24 L22 70 C22 76, 74 76, 74 70 L74 24" fill="#0284c7" />
        <ellipse cx="48" cy="39" rx="26" ry="8" fill="none" stroke="#bae6fd" strokeWidth="2" />
        <ellipse cx="48" cy="54" rx="26" ry="8" fill="none" stroke="#bae6fd" strokeWidth="2" />
        <ellipse cx="48" cy="70" rx="26" ry="8" fill="#0369a1" />
        <circle cx="34" cy="33" r="3" fill="#fde047" className={active ? 'animate-ping' : ''} />
        <circle cx="34" cy="48" r="3" fill="#34d399" className={active ? 'animate-pulse' : ''} />
      </svg>
    );
  }

  if (kind === 'network') {
    return (
      <svg viewBox="0 0 96 96" className={wrapClass} aria-label="Network nodes">
        <line x1="24" y1="64" x2="48" y2="28" stroke="#38bdf8" strokeWidth="3" strokeDasharray="5 4" />
        <line x1="72" y1="64" x2="48" y2="28" stroke="#a855f7" strokeWidth="3" strokeDasharray="5 4" />
        <line x1="24" y1="64" x2="72" y2="64" stroke="#f97316" strokeWidth="3" />
        <circle cx="48" cy="28" r="11" fill="#38bdf8" className={active ? 'animate-pulse' : ''} />
        <circle cx="24" cy="64" r="10" fill="#f97316" />
        <circle cx="72" cy="64" r="10" fill="#a855f7" />
      </svg>
    );
  }

  if (kind === 'electric') {
    return (
      <svg viewBox="0 0 96 96" className={wrapClass} aria-label="Electrical energy">
        <circle cx="48" cy="48" r="30" fill="rgba(251, 191, 36, 0.16)" stroke="#fbbf24" strokeWidth="3" />
        <polygon
          points="52,18 32,50 47,50 42,78 66,44 50,44"
          fill="#fde047"
          stroke="#f59e0b"
          strokeWidth="2"
          className={active ? 'animate-pulse' : ''}
        />
      </svg>
    );
  }

  if (kind === 'plant') {
    return (
      <svg viewBox="0 0 96 96" className={wrapClass} aria-label="Plant and sunlight">
        <circle cx="72" cy="24" r="10" fill="#fde047" className={active ? 'animate-pulse' : ''} />
        <path d="M48 78 L48 40" stroke="#10b981" strokeWidth="4" strokeLinecap="round" />
        <path d="M48 56 C30 56, 24 38, 42 36 C48 42, 48 48, 48 56 Z" fill="#34d399" />
        <path d="M48 48 C66 48, 72 30, 54 28 C48 34, 48 40, 48 48 Z" fill="#10b981" />
      </svg>
    );
  }

  if (kind === 'cpu') {
    return (
      <svg viewBox="0 0 96 96" className={wrapClass} aria-label="Microchip processor">
        <rect x="26" y="26" width="44" height="44" rx="8" fill="#1e293b" stroke="#a78bfa" strokeWidth="3" />
        <rect x="36" y="36" width="24" height="24" rx="4" fill="#8b5cf6" className={active ? 'animate-pulse' : ''} />
        {[36, 48, 60].map((p) => (
          <React.Fragment key={p}>
            <line x1={p} y1="16" x2={p} y2="26" stroke="#38bdf8" strokeWidth="3" />
            <line x1={p} y1="70" x2={p} y2="80" stroke="#38bdf8" strokeWidth="3" />
            <line x1="16" y1={p} x2="26" y2={p} stroke="#38bdf8" strokeWidth="3" />
            <line x1="70" y1={p} x2="80" y2={p} stroke="#38bdf8" strokeWidth="3" />
          </React.Fragment>
        ))}
      </svg>
    );
  }

  if (kind === 'security') {
    return (
      <svg viewBox="0 0 96 96" className={wrapClass} aria-label="Security lock">
        <path d="M34 44 V32 C34 22, 62 22, 62 32 V44" stroke="#cbd5e1" strokeWidth="5" fill="none" />
        <rect x="26" y="42" width="44" height="34" rx="8" fill="#f97316" className={active ? 'animate-pulse' : ''} />
        <circle cx="48" cy="57" r="5" fill="#0f172a" />
        <rect x="46" y="59" width="4" height="9" rx="2" fill="#0f172a" />
      </svg>
    );
  }

  if (kind === 'book') {
    return (
      <svg viewBox="0 0 96 96" className={wrapClass} aria-label="Open textbook">
        <path d="M18 28 C32 24, 44 28, 48 34 V74 C44 68, 32 64, 18 68 Z" fill="#f8fafc" stroke="#38bdf8" strokeWidth="2.5" />
        <path d="M78 28 C64 24, 52 28, 48 34 V74 C52 68, 64 64, 78 68 Z" fill="#e2e8f0" stroke="#38bdf8" strokeWidth="2.5" />
        <line x1="25" y1="40" x2="40" y2="42" stroke="#f97316" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="25" y1="50" x2="40" y2="52" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
        <line x1="56" y1="42" x2="71" y2="40" stroke="#64748b" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 96 96" className={wrapClass} aria-label="Process gear">
      <circle
        cx="48"
        cy="48"
        r="22"
        fill="none"
        stroke="#f97316"
        strokeWidth="10"
        strokeDasharray="10 6"
        className={active ? 'animate-spin' : ''}
        style={{ animationDuration: '6s' }}
      />
      <circle cx="48" cy="48" r="10" fill="#38bdf8" />
    </svg>
  );
}
