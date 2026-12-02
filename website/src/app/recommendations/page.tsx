'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiGet, apiPost, getSavedUser } from '@/lib/api';

interface RecRow {
  id: string;
  currentOpening: string | number;
  recommendedOpening: string | number;
  reason: string;
  status: string;
  expiresAt: string;
  gate?: { name: string; location: string };
}

export default function RecommendationsPage() {
  const [recs, setRecs] = useState<RecRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const user = getSavedUser();
  const canReview = user?.role === 'ADMIN' || user?.role === 'PETUGAS_LAPANGAN';

  const load = async () => {
    try {
      const res = await apiGet<RecRow[]>('/recommendations?limit=50');
      setRecs(res.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat rekomendasi');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleReview = async (id: string, action: 'approve' | 'reject') => {
    setError(null);
    setMessage(null);
    try {
      await apiPost(`/recommendations/${id}/${action}`, {});
      setMessage(`Rekomendasi berhasil di-${action}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses rekomendasi');
    }
  };

  return (
    <AppShell title="Rekomendasi AI Bukaan Pintu">
      <div className="space-y-4">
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

        <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
          {recs.length === 0 ? (
            <p className="p-6 text-sm text-slate-500 text-center">
              Belum ada rekomendasi AI.
            </p>
          ) : (
            recs.map((r) => (
              <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-2xl">
                  <p className="text-sm font-bold text-slate-900">
                    {r.gate?.name ?? 'Pintu Irigasi'} — {r.currentOpening}% →{' '}
                    <span className="text-[#0c2444]">{r.recommendedOpening}%</span>
                  </p>
                  <p className="text-xs text-slate-600 mt-1">{r.reason}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    Status: <strong>{r.status}</strong> • Berlaku s.d.{' '}
                    {new Date(r.expiresAt).toLocaleString('id-ID')}
                  </p>
                </div>
                {canReview && r.status === 'PENDING' && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleReview(r.id, 'approve')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => handleReview(r.id, 'reject')}
                      className="px-3 py-1.5 rounded-lg bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                    >
                      Reject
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
