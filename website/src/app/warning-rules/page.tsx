'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiGet, apiPatch, apiPost } from '@/lib/api';

interface RuleRow {
  id: string;
  name: string;
  sensorType: string;
  parameter: string;
  unit: string;
  riskLevel: string;
  operator: string;
  thresholdValue: number;
  isActive: boolean;
}

export default function WarningRulesPage() {
  const [rules, setRules] = useState<RuleRow[]>([]);
  const [name, setName] = useState('');
  const [sensorType, setSensorType] = useState('WATER_LEVEL');
  const [riskLevel, setRiskLevel] = useState('HIGH');
  const [thresholdValue, setThresholdValue] = useState(150);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await apiGet<RuleRow[]>('/warning-rules?limit=50');
      setRules(res.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat warning rules');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiPost('/warning-rules', {
        name,
        sensorType,
        parameter: sensorType === 'RAINFALL' ? 'rainfall_rate' : 'water_level',
        unit: sensorType === 'RAINFALL' ? 'mm/h' : 'cm',
        riskLevel,
        operator: 'GTE',
        thresholdValue,
        isActive: true,
      });
      setName('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat warning rule');
    }
  };

  const toggleRule = async (r: RuleRow) => {
    try {
      await apiPatch(`/warning-rules/${r.id}/status`, { isActive: !r.isActive });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status rule');
    }
  };

  return (
    <AppShell title="Aturan Early Warning System (EWS)">
      <div className="space-y-6">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <form
          onSubmit={handleCreate}
          className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
        >
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Nama Aturan
            </label>
            <input
              type="text"
              required
              placeholder="Contoh: Siaga TMA Hulu"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Sensor
            </label>
            <select
              value={sensorType}
              onChange={(e) => setSensorType(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="WATER_LEVEL">WATER_LEVEL</option>
              <option value="RAINFALL">RAINFALL</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Ambang (≥) & Risiko
            </label>
            <div className="flex gap-1">
              <input
                type="number"
                value={thresholdValue}
                onChange={(e) => setThresholdValue(Number(e.target.value))}
                className="w-20 px-2 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <select
                value={riskLevel}
                onChange={(e) => setRiskLevel(e.target.value)}
                className="flex-1 px-2 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#0c2444] text-white text-sm font-bold cursor-pointer"
          >
            Tambah Rule
          </button>
        </form>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Nama Rule</th>
                <th className="px-4 py-3">Sensor</th>
                <th className="px-4 py-3">Ambang</th>
                <th className="px-4 py-3">Risiko</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5 font-semibold">{r.name}</td>
                  <td className="px-4 py-2.5 text-xs">{r.sensorType}</td>
                  <td className="px-4 py-2.5 text-xs font-mono">
                    {r.operator} {r.thresholdValue} {r.unit}
                  </td>
                  <td className="px-4 py-2.5 text-xs font-bold">{r.riskLevel}</td>
                  <td className="px-4 py-2.5 text-xs font-bold">
                    {r.isActive ? 'AKTIF' : 'NONAKTIF'}
                  </td>
                  <td className="px-4 py-2.5">
                    <button
                      onClick={() => toggleRule(r)}
                      className="px-2.5 py-1 rounded bg-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      {r.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
