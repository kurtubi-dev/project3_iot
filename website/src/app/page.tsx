'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiGet } from '@/lib/api';

interface DeviceItem {
  id: string;
  deviceCode: string;
  name: string;
  location: string;
  connectionStatus: string;
}

interface GateItem {
  id: string;
  name: string;
  location: string;
  actualOpening: string | number;
  operationalStatus: string;
}

interface WarningItem {
  id: string;
  title: string;
  riskLevel: string;
  status: string;
  lastUpdatedAt: string;
}

interface RecommendationItem {
  id: string;
  status: string;
  recommendedOpening: string | number;
  gate?: { name: string };
}

export default function DashboardPage() {
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [gates, setGates] = useState<GateItem[]>([]);
  const [warnings, setWarnings] = useState<WarningItem[]>([]);
  const [recs, setRecs] = useState<RecommendationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [devRes, gateRes, warnRes, recRes] = await Promise.all([
        apiGet<DeviceItem[]>('/devices?limit=50'),
        apiGet<GateItem[]>('/gates?limit=50'),
        apiGet<WarningItem[]>('/warnings?limit=50'),
        apiGet<RecommendationItem[]>('/recommendations?limit=50'),
      ]);
      setDevices(devRes.data ?? []);
      setGates(gateRes.data ?? []);
      setWarnings(warnRes.data ?? []);
      setRecs(recRes.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const onlineDevices = devices.filter((d) => d.connectionStatus === 'ONLINE').length;
  const activeWarnings = warnings.filter((w) => w.status !== 'RESOLVED').length;
  const pendingRecs = recs.filter((r) => r.status === 'PENDING').length;

  return (
    <AppShell title="Dashboard Operasional">
      <div className="space-y-6">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Perangkat Online"
            value={`${onlineDevices} / ${devices.length}`}
            accent="text-emerald-700"
          />
          <StatCard
            label="Pintu Terdaftar"
            value={`${gates.length}`}
            accent="text-[#0c2444]"
          />
          <StatCard
            label="Peringatan Aktif"
            value={`${activeWarnings}`}
            accent={activeWarnings > 0 ? 'text-red-600' : 'text-slate-800'}
          />
          <StatCard
            label="Rekomendasi AI Pending"
            value={`${pendingRecs}`}
            accent="text-amber-600"
          />
        </div>

        {/* Gates & Warnings */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              Status Pintu Irigasi
            </h3>
            {loading ? (
              <p className="text-sm text-slate-500">Memuat...</p>
            ) : gates.length === 0 ? (
              <p className="text-sm text-slate-500">Belum ada pintu terdaftar.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {gates.map((g) => (
                  <div key={g.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold">{g.name}</p>
                      <p className="text-xs text-slate-500">{g.location}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-[#0c2444]">
                        {g.actualOpening}%
                      </p>
                      <p className="text-xs text-slate-500">{g.operationalStatus}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h3 className="text-sm font-bold text-slate-900 mb-3">
              Peringatan EWS Terbaru
            </h3>
            {loading ? (
              <p className="text-sm text-slate-500">Memuat...</p>
            ) : warnings.length === 0 ? (
              <p className="text-sm text-slate-500">Tidak ada peringatan aktif.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {warnings.slice(0, 6).map((w) => (
                  <div key={w.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">{w.title}</p>
                      <p className="text-xs text-slate-500">
                        {new Date(w.lastUpdatedAt).toLocaleString('id-ID')}
                      </p>
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                      {w.riskLevel} • {w.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function StatCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4">
      <p className="text-xs font-semibold text-slate-500 uppercase">{label}</p>
      <p className={`text-2xl font-extrabold mt-1 ${accent}`}>{value}</p>
    </div>
  );
}
