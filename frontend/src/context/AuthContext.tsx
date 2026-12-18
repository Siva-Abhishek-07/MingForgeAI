'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'student' | 'teacher' | 'admin';
  subjects: string[];
  examDate?: string;
  availableStudyHoursPerDay: number;
  preferredLanguage: 'English' | 'Telugu' | 'Hindi';
  studyStreak: number;
  isDemo?: boolean;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (payload: Record<string, any>) => Promise<UserProfile>;
  demoLogin: (role: 'student' | 'teacher') => Promise<UserProfile>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  async function refreshUser() {
    const token = typeof window !== 'undefined' ? localStorage.getItem('mindforge_token') : null;
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiFetch<{ user: UserProfile }>('/auth/me');
      setUser(data.user);
    } catch {
      localStorage.removeItem('mindforge_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshUser();
  }, []);

  async function login(email: string, password: string) {
    const data = await apiFetch<{ token: string; user: UserProfile }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    localStorage.setItem('mindforge_token', data.token);
    setUser(data.user);
    return data.user;
  }

  async function register(payload: Record<string, any>) {
    const data = await apiFetch<{ token: string; user: UserProfile }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    localStorage.setItem('mindforge_token', data.token);
    setUser(data.user);
    return data.user;
  }

  async function demoLogin(role: 'student' | 'teacher') {
    const data = await apiFetch<{ token: string; user: UserProfile }>('/demo/login', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    localStorage.setItem('mindforge_token', data.token);
    setUser(data.user);
    return data.user;
  }

  function logout() {
    localStorage.removeItem('mindforge_token');
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, demoLogin, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
