const PROD_API_URL = 'https://mingforgeai.onrender.com/api';

function normalizeApiBase(raw?: string): string {
  const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
  const isLocalOrLan =
    host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.') || host.startsWith('10.');
  const fallback = isLocalOrLan ? `http://${host}:5000/api` : PROD_API_URL;
  const candidate = (raw || '').trim();
  const isLocalCandidate = /localhost|127\.0\.0\.1/i.test(candidate);
  const useProd = !isLocalOrLan && (!candidate || isLocalCandidate);
  const base = (useProd ? PROD_API_URL : candidate || fallback)
    .replace(/([^:]\/)\/+/g, '$1')
    .replace(/\/+$/, '')
    .replace(/(\/api)+$/i, '');
  return `${base}/api`;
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

  const base = normalizeApiBase(process.env.NEXT_PUBLIC_API_URL);
  const cleanPath = `/${String(path || '').replace(/^\/+/, '')}`;
  const res = await fetch(`${base}${cleanPath}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data as T;
}
