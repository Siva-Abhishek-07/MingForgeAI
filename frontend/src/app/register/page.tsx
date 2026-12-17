'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BrainCircuit, Mail, ShieldCheck, ArrowLeft, RefreshCw } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/api';
import { PasswordInput } from '@/components/PasswordInput';

export default function RegisterPage() {
  const { refreshUser } = useAuth();
  const router = useRouter();

  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    subjects: 'Data Structures & Algorithms, Database Management Systems',
    examDate: new Date(Date.now() + 21 * 86400000).toLocaleDateString('en-CA'),
    availableStudyHoursPerDay: 3,
    preferredLanguage: 'English',
  });

  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [expirySeconds, setExpirySeconds] = useState(300);
  const [cooldownSeconds, setCooldownSeconds] = useState(60);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (step !== 'otp') return;
    const timer = setInterval(() => {
      setExpirySeconds((s) => (s > 0 ? s - 1 : 0));
      setCooldownSeconds((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [step]);

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    try {
      setError('');
      setInfo('');
      setLoading(true);
      const res = await apiFetch<{ message: string; expiresInSeconds: number; cooldownSeconds: number }>(
        '/auth/send-otp',
        {
          method: 'POST',
          body: JSON.stringify(form),
        }
      );
      setExpirySeconds(res.expiresInSeconds || 300);
      setCooldownSeconds(res.cooldownSeconds || 60);
      setOtpDigits(['', '', '', '', '', '']);
      setInfo(`Verification code sent to ${form.email}`);
      setStep('otp');
      setTimeout(() => inputRefs.current[0]?.focus(), 100);
    } catch (err: any) {
      setError(err.message || 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    const code = otpDigits.join('');
    if (code.length !== 6) {
      setError('Please enter all 6 digits.');
      return;
    }
    try {
      setError('');
      setInfo('');
      setLoading(true);
      const res = await apiFetch<{ token: string }>('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ email: form.email, otp: code }),
      });
      localStorage.setItem('mindforge_token', res.token);
      await refreshUser();
      router.push('/dashboard');
    } catch (err: any) {
      setError(err.message || 'OTP verification failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    try {
      setError('');
      setInfo('');
      setLoading(true);
      const res = await apiFetch<{ message: string; expiresInSeconds: number; cooldownSeconds: number }>(
        '/auth/resend-otp',
        {
          method: 'POST',
          body: JSON.stringify({ email: form.email }),
        }
      );
      setExpirySeconds(res.expiresInSeconds || 300);
      setCooldownSeconds(res.cooldownSeconds || 60);
      setOtpDigits(['', '', '', '', '', '']);
      setInfo('A new verification code has been sent to your email.');
      inputRefs.current[0]?.focus();
    } catch (err: any) {
      setError(err.message || 'Could not resend OTP');
    } finally {
      setLoading(false);
    }
  }

  function handleDigitChange(index: number, value: string) {
    const digit = value.replace(/\D/g, '').slice(-1);
    const next = [...otpDigits];
    next[index] = digit;
    setOtpDigits(next);
    if (digit && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length === 6) {
      e.preventDefault();
      setOtpDigits(pasted.split(''));
      inputRefs.current[5]?.focus();
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="glass-card w-full max-w-lg p-7 space-y-5">
        <div className="text-center space-y-1.5">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-500 flex items-center justify-center">
              <BrainCircuit className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold text-xl">MindForge AI</span>
          </Link>
          <p className="text-xs text-slate-400">
            {step === 'form' ? 'Create your verified student account' : `Enter the 6-digit code sent to ${form.email}`}
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}
        {info && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
            {info}
          </div>
        )}

        {step === 'form' ? (
          <form onSubmit={handleSendOtp} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                <input
                  required
                  minLength={2}
                  maxLength={60}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Aarav Reddy"
                  className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="student@gmail.com"
                  className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Password (8+ chars, letter &amp; number)
                </label>
                <PasswordInput
                  required
                  minLength={8}
                  pattern="(?=.*[A-Za-z])(?=.*\d).{8,}"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Confirm Password</label>
                <PasswordInput
                  required
                  minLength={8}
                  value={form.confirmPassword}
                  onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Subjects (comma separated)</label>
              <input
                value={form.subjects}
                onChange={(e) => setForm({ ...form, subjects: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Target Exam Date</label>
                <input
                  type="date"
                  min={new Date().toLocaleDateString('en-CA')}
                  value={form.examDate}
                  onChange={(e) => setForm({ ...form, examDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Study Hours / Day</label>
                <input
                  type="number"
                  min={0.5}
                  max={16}
                  step={0.5}
                  value={form.availableStudyHoursPerDay}
                  onChange={(e) => setForm({ ...form, availableStudyHoursPerDay: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Preferred Language</label>
                <select
                  value={form.preferredLanguage}
                  onChange={(e) => setForm({ ...form, preferredLanguage: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 text-sm"
                >
                  <option value="English">English</option>
                  <option value="Telugu">Telugu</option>
                  <option value="Hindi">Hindi</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-2.5 rounded-xl text-sm flex items-center justify-center gap-2 mt-2"
            >
              <Mail className="w-4 h-4" />
              {loading ? 'Sending OTP...' : 'Send OTP'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-5">
            <div className="flex justify-center gap-2 sm:gap-3">
              {otpDigits.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    inputRefs.current[i] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleDigitChange(i, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(i, e)}
                  onPaste={handlePaste}
                  aria-label={`OTP digit ${i + 1}`}
                  className="w-11 h-12 sm:w-12 sm:h-14 text-center text-xl font-extrabold rounded-xl border bg-slate-900/80 border-slate-800 focus:border-orange-500"
                />
              ))}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                Expires in:{' '}
                <strong className="text-orange-400 tabular-nums">
                  {Math.floor(expirySeconds / 60)}:{String(expirySeconds % 60).padStart(2, '0')}
                </strong>
              </span>
              <button
                type="button"
                disabled={cooldownSeconds > 0 || loading}
                onClick={handleResendOtp}
                className="text-orange-400 hover:underline disabled:opacity-50 flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {cooldownSeconds > 0 ? `Resend in ${cooldownSeconds}s` : 'Resend OTP'}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading || otpDigits.join('').length !== 6 || expirySeconds === 0}
              className="btn-primary w-full py-2.5 rounded-xl text-sm flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              {loading ? 'Verifying...' : 'Verify OTP & Create Account'}
            </button>

            <button
              type="button"
              onClick={() => {
                setStep('form');
                setError('');
                setInfo('');
              }}
              className="w-full py-2 text-xs text-slate-400 hover:text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Change Email
            </button>
          </form>
        )}

        <p className="text-center text-xs text-slate-400">
          Already registered?{' '}
          <Link href="/login" className="text-orange-400 hover:underline font-semibold">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
