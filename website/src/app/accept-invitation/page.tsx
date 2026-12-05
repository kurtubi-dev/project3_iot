'use client';

import React, { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Droplets, KeyRound, Lock } from 'lucide-react';
import { apiPost, AuthUser } from '@/lib/api';

function AcceptInvitationForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [token, setToken] = useState(searchParams.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!token.trim()) {
      setError('Token undangan wajib diisi.');
      return;
    }
    if (password.length < 8) {
      setError('Kata sandi minimal 8 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiPost<{
        user: AuthUser;
        accessToken: string;
        refreshToken: string;
      }>('/auth/accept-invitation', {
        token: token.trim(),
        password,
      });

      localStorage.setItem('siaga_web_access_token', res.data.accessToken);
      localStorage.setItem('siaga_web_refresh_token', res.data.refreshToken);
      localStorage.setItem('siaga_web_user', JSON.stringify(res.data.user));
      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aktivasi undangan gagal');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="p-6 space-y-4">
      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm font-medium">
          {error}
        </div>
      )}

      <div>
        <label className="block text-sm font-semibold text-slate-700 mb-1">
          Token Undangan
        </label>
        <div className="relative">
          <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Tempel token undangan dari Admin"
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0c2444]"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-slate-700 mb-1">
          Kata Sandi Baru (min. 8 karakter)
        </label>
        <div className="relative">
          <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0c2444]"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-slate-700 mb-1">
          Konfirmasi Kata Sandi
        </label>
        <div className="relative">
          <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0c2444]"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full py-2.5 rounded-lg bg-[#0c2444] hover:bg-[#133563] text-white text-sm font-bold transition disabled:opacity-60 cursor-pointer"
      >
        {loading ? 'Mengaktifkan Akun...' : 'Aktifkan Akun & Masuk'}
      </button>
    </form>
  );
}

export default function AcceptInvitationPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-[#0c2444] text-white p-6 text-center">
          <div className="w-12 h-12 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center mx-auto mb-3">
            <Droplets className="w-6 h-6" />
          </div>
          <p className="text-xs font-bold tracking-widest text-amber-400 uppercase">
            Irigate — Aktivasi Akun
          </p>
          <h1 className="text-xl font-bold mt-1">Terima Undangan Pengguna</h1>
        </div>
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Memuat...</div>}>
          <AcceptInvitationForm />
        </Suspense>
      </div>
    </div>
  );
}
