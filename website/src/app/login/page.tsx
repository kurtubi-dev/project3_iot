'use client';

import React, { useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { useRouter } from 'next/navigation';
import { Droplets, Lock, Mail } from 'lucide-react';
import { login, loginWithGoogle } from '@/lib/api';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: { theme?: string; size?: string; width?: number }
          ) => void;
        };
      };
    };
  }
}

export default function LoginPage() {
  const router = useRouter();
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const [gsiLoaded, setGsiLoaded] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Email dan kata sandi wajib diisi.');
      return;
    }

    setLoading(true);
    try {
      await login(email, password);
      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login gagal');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !gsiLoaded || !googleBtnRef.current) return;
    if (!window.google?.accounts?.id) return;

    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: async (res) => {
        if (!res.credential) {
          setError('Google tidak mengembalikan ID Token.');
          return;
        }
        setError(null);
        setLoading(true);
        try {
          await loginWithGoogle(res.credential);
          router.replace('/');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Login Google gagal');
        } finally {
          setLoading(false);
        }
      },
    });

    googleBtnRef.current.innerHTML = '';
    window.google.accounts.id.renderButton(googleBtnRef.current, {
      theme: 'outline',
      size: 'large',
      width: 360,
    });
  }, [gsiLoaded, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
      {GOOGLE_CLIENT_ID && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onLoad={() => setGsiLoaded(true)}
        />
      )}

      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-[#0c2444] text-white p-6 text-center">
          <div className="w-12 h-12 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center mx-auto mb-3">
            <Droplets className="w-6 h-6" />
          </div>
          <p className="text-xs font-bold tracking-widest text-amber-400 uppercase">
            Dinas PUPR Kab. Subang — Bidang SDA
          </p>
          <h1 className="text-xl font-bold mt-1">Irigate Dashboard</h1>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Email Kedinasan
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@irrigation.local"
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#0c2444]"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Kata Sandi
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

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-[#0c2444] hover:bg-[#133563] text-white text-sm font-bold transition disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'Memproses...' : 'Masuk ke Dashboard'}
          </button>

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink mx-3 text-xs text-slate-400 font-medium">
              ATAU SSO GOOGLE
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {GOOGLE_CLIENT_ID ? (
            <div ref={googleBtnRef} className="flex justify-center min-h-[40px]" />
          ) : (
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
              Isi <code className="font-mono">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> di{' '}
              <code className="font-mono">.env.local</code> untuk mengaktifkan tombol SSO Google
              (hanya akun terdaftar yang dapat masuk).
            </div>
          )}

        
        </form>
      </div>
    </div>
  );
}
