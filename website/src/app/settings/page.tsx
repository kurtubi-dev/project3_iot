'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiGet, apiPatch } from '@/lib/api';

interface ConfigRow {
  id: string;
  key: string;
  value: unknown;
  description?: string | null;
}

interface AuditRow {
  id: string;
  action: string;
  resourceType: string;
  createdAt: string;
  user?: { name: string; email: string } | null;
}

export default function SettingsPage() {
  const [configs, setConfigs] = useState<ConfigRow[]>([]);
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = async () => {
    try {
      const [cRes, aRes] = await Promise.all([
        apiGet<ConfigRow[]>('/runtime-configs'),
        apiGet<AuditRow[]>('/audit-logs?page=1&limit=30'),
      ]);
      setConfigs(cRes.data ?? []);
      setLogs(aRes.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat konfigurasi & audit');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const updateConfigValue = async (key: string, currentVal: unknown) => {
    const input = window.prompt(
      `Masukkan nilai baru untuk "${key}" (JSON atau angka):`,
      JSON.stringify(currentVal)
    );
    if (input === null) return;
    setError(null);
    setMessage(null);
    try {
      const parsed = JSON.parse(input) as unknown;
      await apiPatch(`/runtime-configs/${key}`, { value: parsed });
      setMessage(`Config "${key}" berhasil diperbarui.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Format nilai tidak valid');
    }
  };

  return (
    <AppShell title="Runtime Configuration & Audit Log">
      <div className="space-y-6">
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

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="text-sm font-bold">Runtime Configurations</h3>
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Key</th>
                <th className="px-4 py-3">Value</th>
                <th className="px-4 py-3">Deskripsi</th>
                <th className="px-4 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {configs.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-2.5 font-mono text-xs font-bold">{c.key}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">
                    {JSON.stringify(c.value)}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">
                    {c.description ?? '-'}
                  </td>
                  <td className="px-4 py-2.5">
                    <button
                      onClick={() => updateConfigValue(c.key, c.value)}
                      className="px-2.5 py-1 rounded bg-[#0c2444] text-white text-xs font-semibold cursor-pointer"
                    >
                      Ubah
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="text-sm font-bold">Audit Log Terbaru</h3>
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Waktu</th>
                <th className="px-4 py-3">Aktor</th>
                <th className="px-4 py-3">Aksi</th>
                <th className="px-4 py-3">Resource</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                    Belum ada catatan audit log.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 text-xs text-slate-600">
                      {new Date(l.createdAt).toLocaleString('id-ID')}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      {l.user ? `${l.user.name} (${l.user.email})` : 'Sistem'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs font-bold">
                      {l.action}
                    </td>
                    <td className="px-4 py-2.5 text-xs">{l.resourceType}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
