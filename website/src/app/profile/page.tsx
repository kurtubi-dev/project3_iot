'use client';

import React, { useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { AppShell } from '@/components/AppShell';
import { apiPost, getSavedUser, logout } from '@/lib/api';
import { useRouter } from 'next/navigation';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '';

export default function ProfilePage() {
  const router = useRouter();
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const [gsiLoaded, setGsiLoaded] = useState(false);

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const user = getSavedUser();

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiPost('/auth/change-password', { oldPassword, newPassword });
      setMessage('Password berhasil diperbarui. Silakan login kembali.');
      await logout();
      router.replace('/login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengganti password');
    }
  };

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !gsiLoaded || !googleBtnRef.current) return;
    const g = (window as unknown as {
      google?: {
        accounts: {
          id: {
            initialize: (cfg: {
              client_id: string;
              callback: (res: { credential?: string }) => void;
            }) => void;
            renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
          };
        };
      };
    }).google;
    if (!g?.accounts?.id) return;

    g.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: async (res) => {
        if (!res.credential) return;
        setError(null);
        setMessage(null);
        try {
          const linked = await apiPost<{ googleEmail: string }>('/auth/google/link', {
            idToken: res.credential,
          });
          setMessage(`Akun Google (${linked.data.googleEmail}) berhasil ditautkan.`);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Gagal menautkan akun Google');
        }
      },
    });
    googleBtnRef.current.innerHTML = '';
    g.accounts.id.renderButton(googleBtnRef.current, {
      theme: 'outline',
      size: 'large',
    });
  }, [gsiLoaded]);

  return (
    <AppShell title="Profil & Keamanan Akun">
      {GOOGLE_CLIENT_ID && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onLoad={() => setGsiLoaded(true)}
        />
      )}

      <div className="max-w-2xl space-y-6">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}
        {message && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">
            {message}
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Informasi Akun</h3>
          <div className="space-y-1 text-sm">
            <p>
              <span className="text-slate-500">Nama:</span>{' '}
              <strong>{user?.name ?? '-'}</strong>
            </p>
            <p>
              <span className="text-slate-500">Email:</span>{' '}
              <strong>{user?.email ?? '-'}</strong>
            </p>
            <p>
              <span className="text-slate-500">Role:</span>{' '}
              <strong>{user?.role ?? '-'}</strong>
            </p>
          </div>
        </div>

        <form
          onSubmit={handleChangePassword}
          className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
        >
          <h3 className="text-sm font-bold text-slate-900">Ganti Kata Sandi</h3>
          <input
            type="password"
            required
            placeholder="Kata Sandi Lama"
            value={oldPassword}
            onChange={(e) => setOldPassword(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
          <input
            type="password"
            required
            minLength={8}
            placeholder="Kata Sandi Baru (min. 8 karakter)"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#0c2444] text-white text-sm font-bold cursor-pointer"
          >
            Simpan Kata Sandi Baru
          </button>
        </form>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Tautkan Akun Google SSO</h3>
          <p className="text-xs text-slate-600">
            Tautkan akun Google agar Anda bisa masuk menggunakan tombol Sign in with Google.
          </p>
          {GOOGLE_CLIENT_ID ? (
            <div ref={googleBtnRef} className="min-h-[40px]" />
          ) : (
            <p className="text-xs text-slate-500">
              NEXT_PUBLIC_GOOGLE_CLIENT_ID belum dikonfigurasi.
            </p>
          )}
        </div>
      </div>
    </AppShell>
  );
}
