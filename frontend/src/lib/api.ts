const PROD_API_URL = 'https://mingforgeai.onrender.com/api';

function normalizeApiBase(raw?: string): string {
  const fallback =
    typeof window !== 'undefined' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1'
      ? PROD_API_URL
      : 'http://localhost:5000/api';
  const candidate = (raw || '').trim();
  const isLocalCandidate = /localhost|127\.0\.0\.1/i.test(candidate);
  const useProd =
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1' &&
    (!candidate || isLocalCandidate);
  const base = (useProd ? PROD_API_URL : candidate || fallback).replace(/\/+$/, '');
  return base.endsWith('/api') ? base : `${base}/api`;
}

const API_BASE = normalizeApiBase(process.env.NEXT_PUBLIC_API_URL);

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('mindforge_token');
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (typeof window !== 'undefined') {
    headers['X-Timezone-Offset'] = String(-new Date().getTimezoneOffset());
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}
