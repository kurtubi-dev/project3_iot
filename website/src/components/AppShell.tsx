'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Droplets,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldAlert,
  Sparkles,
  UserCircle,
  Users,
} from 'lucide-react';
import { AuthUser, getAccessToken, getSavedUser, logout } from '@/lib/api';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/telemetry', label: 'Telemetri', icon: Activity },
  { href: '/gates', label: 'Pintu & Operasi', icon: Droplets },
  { href: '/warnings', label: 'Peringatan EWS', icon: AlertTriangle },
  { href: '/recommendations', label: 'Rekomendasi AI', icon: Sparkles },
  { href: '/profile', label: 'Profil & Keamanan', icon: UserCircle },
  { href: '/users', label: 'Pengguna', icon: Users, adminOnly: true },
  { href: '/devices', label: 'Perangkat & Sensor', icon: Cpu, adminOnly: true },
  { href: '/warning-rules', label: 'Aturan EWS', icon: ShieldAlert, adminOnly: true },
  { href: '/settings', label: 'Config & Audit', icon: Settings, adminOnly: true },
];

export function AppShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const saved = getSavedUser();
    const token = getAccessToken();
    if (!saved || !token) {
      router.replace('/login');
      return;
    }
    setUser(saved);
    setReady(true);
  }, [router]);

  if (!ready || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-600 text-sm">
        Memeriksa sesi...
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.adminOnly || user.role === 'ADMIN'
  );

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <div className="min-h-screen flex bg-slate-100 text-slate-900">
      {/* Sidebar */}
      <aside className="w-64 bg-[#0c2444] text-white flex flex-col shrink-0">
        <div className="p-5 border-b border-white/10">
          <p className="text-xs font-bold tracking-widest text-amber-400 uppercase">
            PUPR Kab. Subang
          </p>
          <h1 className="text-lg font-bold mt-1">Irigate Web</h1>
          <p className="text-xs text-slate-300 mt-0.5">Portal Admin & Pengelola</p>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition ${
                  active
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10">
          <div className="mb-3">
            <p className="text-sm font-semibold truncate">{user.name}</p>
            <p className="text-xs text-amber-300 font-medium">{user.role}</p>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-red-600/80 text-sm font-semibold transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">{title}</h2>
          <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
            {user.email}
          </span>
        </header>
        <main className="flex-1 p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
