export type UserRole = 'ADMIN' | 'PETUGAS_LAPANGAN' | 'PENGELOLA';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: UserRole;
}

export interface ApiResponseEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  error?: {
    code: string;
    details?: unknown;
  };
}

const ACCESS_KEY = 'siaga_web_access_token';
const REFRESH_KEY = 'siaga_web_refresh_token';
const USER_KEY = 'siaga_web_user';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:5000/api/v1';

export function getSavedUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(ACCESS_KEY);
}

function saveSession(accessToken: string, refreshToken: string, user?: AuthUser) {
  localStorage.setItem(ACCESS_KEY, accessToken);
  localStorage.setItem(REFRESH_KEY, refreshToken);
  if (user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }
}

export function clearSession() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

async function tryRefresh(): Promise<boolean> {
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return false;

  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return false;
    const json = (await res.json()) as ApiResponseEnvelope<{
      accessToken: string;
      refreshToken: string;
    }>;
    if (!json.success || !json.data) return false;
    saveSession(json.data.accessToken, json.data.refreshToken);
    return true;
  } catch {
    return false;
  }
}

export async function apiRequest<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'PUT',
  path: string,
  body?: unknown,
  retry = true
): Promise<ApiResponseEnvelope<T>> {
  const token = getAccessToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  if (res.status === 401 && retry) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      return apiRequest<T>(method, path, body, false);
    }
    clearSession();
  }

  const json = (await res.json()) as ApiResponseEnvelope<T>;
  if (!res.ok || !json.success) {
    throw new Error(json.message || 'Permintaan ke server gagal');
  }
  return json;
}

export const apiGet = <T>(path: string) => apiRequest<T>('GET', path);
export const apiPost = <T>(path: string, body?: unknown) =>
  apiRequest<T>('POST', path, body);
export const apiPatch = <T>(path: string, body?: unknown) =>
  apiRequest<T>('PATCH', path, body);

export async function login(email: string, password: string): Promise<AuthUser> {
  const res = await apiPost<{
    user: AuthUser;
    accessToken: string;
    refreshToken: string;
  }>('/auth/login', { email: email.trim(), password });

  saveSession(res.data.accessToken, res.data.refreshToken, res.data.user);
  return res.data.user;
}

export async function loginWithGoogle(idToken: string): Promise<AuthUser> {
  const res = await apiPost<{
    user: AuthUser;
    accessToken: string;
    refreshToken: string;
  }>('/auth/google', { idToken });

  saveSession(res.data.accessToken, res.data.refreshToken, res.data.user);
  return res.data.user;
}

export async function logout(): Promise<void> {
  try {
    await apiPost('/auth/logout');
  } catch {
    // ignore
  } finally {
    clearSession();
  }
}
