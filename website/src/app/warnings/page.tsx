'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiGet, apiPatch, getSavedUser } from '@/lib/api';

interface WarningRow {
  id: string;
  warningType: string;
  riskLevel: string;
  title: string;
  description: string;
  status: string;
  lastUpdatedAt: string;
  sensor?: { name: string };
}

export default function WarningsPage() {
  const [warnings, setWarnings] = useState<WarningRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const user = getSavedUser();
  const canAck = user?.role === 'ADMIN' || user?.role === 'PETUGAS_LAPANGAN';

  const load = async () => {
    try {
      const res = await apiGet<WarningRow[]>('/warnings?limit=50');
      setWarnings(res.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat warnings');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAction = async (id: string, action: 'acknowledge' | 'resolve') => {
    try {
      await apiPatch(`/warnings/${id}/${action}`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui status warning');
    }
  };

  return (
    <AppShell title="Peringatan Dini (EWS)">
      <div className="space-y-4">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
          {warnings.length === 0 ? (
            <p className="p-6 text-sm text-slate-500 text-center">
              Tidak ada data peringatan EWS.
            </p>
          ) : (
            warnings.map((w) => (
              <div key={w.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      {w.riskLevel}
                    </span>
                    <span className="text-xs font-semibold text-slate-500">
                      {w.warningType} • {w.status}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 mt-1">{w.title}</p>
                  <p className="text-xs text-slate-600 mt-0.5">{w.description}</p>
                </div>
                {canAck && w.status !== 'RESOLVED' && (
                  <div className="flex gap-2">
                    {w.status === 'ACTIVE' && (
                      <button
                        onClick={() => handleAction(w.id, 'acknowledge')}
                        className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold cursor-pointer"
                      >
                        Acknowledge
                      </button>
                    )}
                    <button
                      onClick={() => handleAction(w.id, 'resolve')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Resolve
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
