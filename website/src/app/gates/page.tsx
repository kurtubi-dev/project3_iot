'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiGet, apiPost, getSavedUser } from '@/lib/api';

interface GateRow {
  id: string;
  gateCode: string;
  name: string;
  location: string;
  actualOpening: string | number;
  operationalStatus: string;
}

interface CommandRow {
  id: string;
  commandType: string;
  targetOpening: string | number;
  status: string;
  source: string;
  createdAt: string;
  gate?: { name: string };
  creator?: { name: string };
}

export default function GatesPage() {
  const [gates, setGates] = useState<GateRow[]>([]);
  const [commands, setCommands] = useState<CommandRow[]>([]);
  const [selectedGateId, setSelectedGateId] = useState('');
  const [targetOpening, setTargetOpening] = useState(50);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const user = getSavedUser();
  const canOperate = user?.role === 'ADMIN' || user?.role === 'PETUGAS_LAPANGAN';

  const load = async () => {
    try {
      const [gRes, cRes] = await Promise.all([
        apiGet<GateRow[]>('/gates?limit=50'),
        apiGet<CommandRow[]>('/gate-commands?limit=30'),
      ]);
      setGates(gRes.data ?? []);
      setCommands(cRes.data ?? []);
      if (!selectedGateId && gRes.data?.length) {
        setSelectedGateId(gRes.data[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data pintu');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreateCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (!selectedGateId) return;
    try {
      await apiPost('/gate-commands', {
        gateId: selectedGateId,
        commandType:
          targetOpening === 100
            ? 'OPEN'
            : targetOpening === 0
              ? 'CLOSE'
              : 'SET_PERCENTAGE',
        targetOpening,
        source: 'MANUAL',
      });
      setMessage('Perintah pintu berhasil dibuat (PENDING).');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat perintah');
    }
  };

  const handleAction = async (id: string, action: 'approve' | 'cancel') => {
    setError(null);
    setMessage(null);
    try {
      await apiPost(`/gate-commands/${id}/${action}`);
      setMessage(`Perintah berhasil di-${action}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Gagal ${action} perintah`);
    }
  };

  return (
    <AppShell title="Pintu Irigasi & Riwayat Operasi">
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

        {canOperate && gates.length > 0 && (
          <form
            onSubmit={handleCreateCommand}
            className="bg-white rounded-xl border border-slate-200 p-5 flex flex-wrap items-end gap-4"
          >
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Pilih Pintu Irigasi
              </label>
              <select
                value={selectedGateId}
                onChange={(e) => setSelectedGateId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                {gates.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.actualOpening}%)
                  </option>
                ))}
              </select>
            </div>
            <div className="w-40">
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Target Bukaan (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={targetOpening}
                onChange={(e) => setTargetOpening(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#0c2444] text-white text-sm font-bold cursor-pointer"
            >
              Buat Command
            </button>
          </form>
        )}

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">Daftar Perintah Pintu</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Pintu</th>
                  <th className="px-4 py-3">Tipe / Target</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Pembuat</th>
                  {canOperate && <th className="px-4 py-3">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {commands.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                      Belum ada perintah pintu.
                    </td>
                  </tr>
                ) : (
                  commands.map((cmd) => (
                    <tr key={cmd.id}>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {new Date(cmd.createdAt).toLocaleString('id-ID')}
                      </td>
                      <td className="px-4 py-2.5 font-semibold">
                        {cmd.gate?.name ?? '-'}
                      </td>
                      <td className="px-4 py-2.5">
                        {cmd.commandType} ({cmd.targetOpening}%)
                      </td>
                      <td className="px-4 py-2.5 font-bold text-xs">{cmd.status}</td>
                      <td className="px-4 py-2.5 text-xs">{cmd.creator?.name ?? '-'}</td>
                      {canOperate && (
                        <td className="px-4 py-2.5 space-x-2">
                          {cmd.status === 'PENDING' && (
                            <>
                              <button
                                onClick={() => handleAction(cmd.id, 'approve')}
                                className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => handleAction(cmd.id, 'cancel')}
                                className="px-2.5 py-1 rounded bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
