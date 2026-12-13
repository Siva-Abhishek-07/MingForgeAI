'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BrainCircuit,
  Sparkles,
  GitBranch,
  Target,
  CalendarClock,
  TrendingUp,
  ArrowRight,
  GraduationCap,
  Play,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

const capabilities = [
  {
    step: '01',
    title: 'Diagnose',
    desc: 'Pinpoints exact misconceptions behind every wrong answer using confidence-weighted quizzes.',
    icon: Target,
    color: 'text-orange-400',
  },
  {
    step: '02',
    title: 'Trace',
    desc: 'Walks your prerequisite concept graph backwards to uncover the earliest missing foundation.',
    icon: GitBranch,
    color: 'text-purple-400',
  },
  {
    step: '03',
    title: 'Explain',
    desc: 'Delivers 9-part Gemini AI tutoring in English, Telugu, or Hindi grounded in your PDF notes.',
    icon: Sparkles,
    color: 'text-sky-400',
  },
  {
    step: '04',
    title: 'Plan',
    desc: 'Builds a priority-ranked daily schedule with spaced repetition from your exam date & hours.',
    icon: CalendarClock,
    color: 'text-emerald-400',
  },
  {
    step: '05',
    title: 'Adapt',
    desc: 'Updates Bayesian Knowledge Tracing mastery after every question and auto-adjusts future plans.',
    icon: TrendingUp,
    color: 'text-amber-400',
  },
];

export default function HomePage() {
  const { demoLogin } = useAuth();
  const router = useRouter();
  const [busyRole, setBusyRole] = useState<'student' | 'teacher' | null>(null);
  const [error, setError] = useState('');

  async function handleDemo(role: 'student' | 'teacher') {
    try {
      setError('');
      setBusyRole(role);
      await demoLogin(role);
      router.push(role === 'teacher' ? '/teacher' : '/dashboard');
    } catch (err: any) {
      setError(err.message || 'Could not start demo mode. Ensure backend is running.');
    } finally {
      setBusyRole(null);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Navbar */}
      <header className="border-b border-slate-800/70 bg-[#060914]/80 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-purple-600 flex items-center justify-center shadow-lg shadow-orange-500/20">
              <BrainCircuit className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight">MindForge AI</span>
              <span className="hidden sm:inline-block ml-2 text-[11px] px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-300 border border-orange-500/30">
                HACKOVERFLOW 2K26 • StudySync
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="px-4 py-2 rounded-xl text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800/60 transition"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="btn-primary px-4 py-2 rounded-xl text-sm shadow-lg shadow-orange-500/20"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 w-full">
        <div className="text-center max-w-4xl mx-auto space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-purple-500/10 border border-purple-500/30 text-xs font-semibold text-purple-300">
            <Sparkles className="w-3.5 h-3.5 text-orange-400" />
            Inspired by Bloom&apos;s 2-Sigma Tutoring • Powered by Gemini &amp; Bayesian Knowledge Tracing
          </div>

          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.1]">
            Others show what you got wrong.{' '}
            <span className="gradient-text">MindForge AI shows why, and what to study next.</span>
          </h1>

          <p className="text-base sm:text-lg text-slate-400 max-w-2xl mx-auto leading-relaxed">
            Upload your syllabus, notes, or past papers. MindForge AI detects misconceptions, traces
            mistakes back to missing prerequisite concepts, explains in your language, and adapts your
            daily study plan in real time.
          </p>

          {error && (
            <div className="max-w-lg mx-auto p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
              {error}
            </div>
          )}

          {/* One-Click Hackathon Demo Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              onClick={() => handleDemo('student')}
              disabled={busyRole !== null}
              className="btn-primary px-6 py-3.5 rounded-xl text-sm flex items-center gap-2 shadow-xl shadow-orange-500/20"
            >
              <Play className="w-4 h-4 fill-current" />
              {busyRole === 'student' ? 'Loading Demo...' : 'One-Click Student Demo'}
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              onClick={() => handleDemo('teacher')}
              disabled={busyRole !== null}
              className="px-6 py-3.5 rounded-xl text-sm font-semibold bg-slate-900/90 hover:bg-slate-800 border border-purple-500/40 text-purple-200 flex items-center gap-2 transition"
            >
              <GraduationCap className="w-4 h-4 text-purple-400" />
              {busyRole === 'teacher' ? 'Loading Teacher...' : 'One-Click Teacher Demo'}
            </button>
          </div>
        </div>

        {/* 5 Core Capabilities */}
        <div className="mt-16 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {capabilities.map((cap) => {
            const Icon = cap.icon;
            return (
              <div key={cap.step} className="glass-card glass-card-hover p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-slate-500">{cap.step}</span>
                    <Icon className={`w-5 h-5 ${cap.color}`} />
                  </div>
                  <h3 className="font-bold text-base text-slate-100 mb-1.5">{cap.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{cap.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
