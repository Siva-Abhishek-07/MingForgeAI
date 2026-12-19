'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BrainCircuit,
  LayoutDashboard,
  FileUp,
  Sparkles,
  GitBranch,
  CalendarClock,
  GraduationCap,
  LogOut,
  Menu,
  X,
  Flame,
  ShieldCheck,
  Timer,
  Layers,
  MessageSquare,
  Network,
  Clapperboard,
  Sun,
  Moon,
  BookOpen,
  FileText,
  Library,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

const studentNav = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/materials', label: 'Study Materials', icon: FileUp },
  { href: '/syllabus', label: 'Syllabus Explorer', icon: BookOpen },
  { href: '/textbooks', label: 'Textbook Library', icon: Library },
  { href: '/planner', label: 'Adaptive Planner', icon: CalendarClock },
  { href: '/assistant', label: 'Subjective Exam Prep', icon: MessageSquare },
  { href: '/video-overviews', label: 'AI Video Overviews', icon: Clapperboard },
  { href: '/quiz', label: 'AI Quiz & Diagnosis', icon: Sparkles },
  { href: '/flashcards', label: 'Revision Cards', icon: Layers },
  { href: '/mind-maps', label: 'AI Mind Maps', icon: Network },
  { href: '/knowledge-graph', label: 'Prerequisite Graph', icon: GitBranch },
  { href: '/focus', label: 'Focus Mode', icon: Timer },
];

const teacherNav = [
  { href: '/teacher', label: 'Teacher Console', icon: GraduationCap },
];

export function AppShell({
  children,
  requiredRole,
}: {
  children: React.ReactNode;
  requiredRole?: 'student' | 'teacher';
}) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('mindforge_theme') : null;
    if (saved === 'light' || saved === 'dark') {
      setTheme(saved);
      document.documentElement.classList.toggle('dark', saved === 'dark');
    }
    const savedSidebar = typeof window !== 'undefined' ? localStorage.getItem('mindforge_sidebar_collapsed') : null;
    if (savedSidebar === 'true') setDesktopCollapsed(true);
  }, []);

  function toggleDesktopSidebar() {
    setDesktopCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('mindforge_sidebar_collapsed', String(next));
      }
      return next;
    });
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('mindforge_theme', next);
    document.documentElement.classList.toggle('dark', next === 'dark');
  }

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    } else if (!loading && user && requiredRole && user.role !== requiredRole) {
      router.replace(user.role === 'teacher' ? '/teacher' : '/dashboard');
    }
  }, [user, loading, requiredRole, router]);

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-purple-600 animate-pulse flex items-center justify-center">
            <BrainCircuit className="w-6 h-6 text-white" />
          </div>
          <p className="text-sm text-slate-400">Loading MindForge AI...</p>
        </div>
      </div>
    );
  }

  const navItems = user.role === 'teacher' ? teacherNav : studentNav;

  function handleLogout() {
    logout();
    router.push('/login');
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between px-4 py-3 border-b border-slate-800/80 bg-[#080c1a]/90 backdrop-blur sticky top-0 z-40">
        <Link href={user.role === 'teacher' ? '/teacher' : '/dashboard'} className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-orange-500 to-purple-600 flex items-center justify-center">
            <BrainCircuit className="w-5 h-5 text-white" />
          </div>
          <span className="font-bold text-lg tracking-tight">MindForge AI</span>
        </Link>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="p-2 rounded-lg border border-slate-800 text-slate-300"
          aria-label="Toggle Menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Sidebar */}
      <aside
        className={`${mobileOpen ? 'fixed inset-y-0 left-0 z-50 block' : 'hidden'} ${
          desktopCollapsed ? 'lg:hidden' : 'lg:flex'
        } w-68 shrink-0 border-r border-slate-800/80 bg-[#070a15]/95 backdrop-blur-xl p-5 flex-col justify-between`}
      >
        <div>
          <div className="hidden lg:flex items-center justify-between gap-2 mb-8">
            <Link
              href={user.role === 'teacher' ? '/teacher' : '/dashboard'}
              className="flex items-center gap-3"
            >
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 via-orange-600 to-purple-600 flex items-center justify-center shadow-lg shadow-orange-500/20">
                <BrainCircuit className="w-6 h-6 text-white" />
              </div>
              <div>
                <div className="font-bold text-lg leading-none tracking-tight">MindForge AI</div>
                <div className="text-[11px] text-slate-400 mt-1">StudySync • Bloom 2-Sigma</div>
              </div>
            </Link>
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="p-1.5 rounded-lg border border-slate-800 text-slate-400 hover:text-orange-300 hover:border-orange-500/50 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          {user.isDemo && (
            <div className="mb-5 px-3 py-2 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center gap-2 text-xs text-purple-300">
              <ShieldCheck className="w-4 h-4 shrink-0 text-purple-400" />
              <span>Hackathon Demo Account</span>
            </div>
          )}

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-all ${active
                    ? 'bg-gradient-to-r from-orange-500/20 to-purple-500/15 text-orange-300 border border-orange-500/30 shadow-sm'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                    }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-orange-400' : 'text-slate-400'}`} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-8 pt-5 border-t border-slate-800/80 space-y-3">
          {user.role === 'student' && (
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-orange-500/10 border border-orange-500/20">
              <div className="flex items-center gap-2 text-xs text-orange-300">
                <Flame className="w-4 h-4 text-orange-400" />
                <span>Study Streak</span>
              </div>
              <span className="text-sm font-bold text-orange-300">{user.studyStreak}d</span>
            </div>
          )}

          <div className="px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800/70">
            <div className="text-sm font-semibold text-slate-100 truncate">{user.name}</div>
            <div className="text-xs text-slate-400 truncate">{user.email}</div>
            <div className="mt-1 inline-block text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-slate-300">
              {user.role}
            </div>
          </div>

          <button
            onClick={toggleTheme}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white bg-slate-800/60 hover:bg-slate-700/60 border border-slate-700/60 transition cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-orange-400" /> : <Moon className="w-3.5 h-3.5 text-purple-400" />}
            {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          </button>

          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white bg-slate-800/60 hover:bg-rose-500/20 border border-slate-700/60 hover:border-rose-500/40 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
        {desktopCollapsed && (
          <div className="hidden lg:flex mb-4">
            <button
              type="button"
              onClick={toggleDesktopSidebar}
              className="px-3 py-1.5 rounded-xl border border-slate-700/80 text-xs font-semibold text-slate-200 hover:border-orange-500/50 flex items-center gap-1.5 cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5 text-orange-400" />
              Open Menu
            </button>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
