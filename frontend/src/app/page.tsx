'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BrainCircuit,
  ArrowRight,
  GraduationCap,
  Play,
  CheckCircle2,
  GitBranch,
  CalendarClock,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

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
    <div className="min-h-screen flex flex-col bg-[#09090b] text-zinc-100">
      {/* Top Bar */}
      <header className="border-b border-zinc-800/80 bg-[#09090b]/95 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-orange-500 flex items-center justify-center">
              <BrainCircuit className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold text-base tracking-tight">MindForge</span>
            <span className="hidden sm:inline-block text-xs text-zinc-500 ml-1">
              / StudySync
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="px-3.5 py-1.5 rounded-lg text-sm font-medium text-zinc-300 hover:text-white hover:bg-zinc-900 transition"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="btn-primary px-3.5 py-1.5 rounded-lg text-sm flex items-center"
            >
              Get started
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-20 w-full space-y-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Copy */}
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 border border-zinc-800 rounded-full px-3 py-1 bg-zinc-900/60">
              <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
              HACKOVERFLOW 2K26 • Adaptive Tutoring System
            </div>

            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-zinc-50 leading-[1.12]">
              Others show what you got wrong.{' '}
              <span className="text-orange-400">MindForge shows why, and what to study next.</span>
            </h1>

            <p className="text-base text-zinc-400 max-w-xl leading-relaxed">
              Upload your syllabus, notes, or past papers. MindForge detects the exact misconception
              behind your answer, traces it to missing prerequisite concepts, explains it in your
              language, and adjusts your study schedule.
            </p>

            {error && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                onClick={() => handleDemo('student')}
                disabled={busyRole !== null}
                className="btn-primary px-5 py-2.5 rounded-lg text-sm flex items-center gap-2"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {busyRole === 'student' ? 'Loading...' : 'Try Student Demo'}
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                onClick={() => handleDemo('teacher')}
                disabled={busyRole !== null}
                className="px-5 py-2.5 rounded-lg text-sm font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 flex items-center gap-2 transition cursor-pointer"
              >
                <GraduationCap className="w-4 h-4 text-zinc-400" />
                {busyRole === 'teacher' ? 'Loading...' : 'Teacher Console'}
              </button>
            </div>
          </div>

          {/* Right: Concrete Example Card (looks like real product UI, not AI fluff) */}
          <div className="lg:col-span-5">
            <div className="glass-card p-5 space-y-4">
              <div className="flex items-center justify-between text-xs text-zinc-400 border-b border-zinc-800 pb-3">
                <span className="font-medium text-zinc-200">Live Diagnosis Example</span>
                <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">CS301 • Trees</span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="text-zinc-400">Student answered <span className="text-rose-400 font-semibold">O(n)</span> for Binary Search:</div>
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-200">
                  Misconception: &ldquo;Confusing linear search with binary search.&rdquo;
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="text-zinc-400">Prerequisite trace:</div>
                <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                  <span className="px-2 py-1 rounded bg-zinc-800 text-zinc-300">Data Structures (84%)</span>
                  <span className="text-zinc-600">→</span>
                  <span className="px-2 py-1 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300">
                    Binary Trees (42% • Gap)
                  </span>
                  <span className="text-zinc-600">→</span>
                  <span className="px-2 py-1 rounded bg-zinc-800 text-zinc-300">BST (31%)</span>
                </div>
              </div>

              <div className="pt-2 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
                <span>BKT Mastery updated</span>
                <span className="text-emerald-400 font-semibold">Plan adapted automatically</span>
              </div>
            </div>
          </div>
        </div>

        {/* 3-Column Workflow Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-6 border-t border-zinc-800/80">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <CheckCircle2 className="w-4 h-4 text-orange-400" />
              Diagnose &amp; Trace
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Every wrong option maps to a specific misconception. We walk your prerequisite graph
              backwards to find the earliest missing concept.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <GitBranch className="w-4 h-4 text-purple-400" />
              Explain in Your Language
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Get 9-part explanations grounded in your uploaded PDFs in English, Telugu, or Hindi,
              cached for instant review.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <CalendarClock className="w-4 h-4 text-emerald-400" />
              Plan &amp; Adapt
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Bayesian Knowledge Tracing updates after every question and automatically reprioritizes
              your daily study schedule.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
