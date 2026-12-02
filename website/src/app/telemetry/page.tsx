'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiGet } from '@/lib/api';

interface LatestSensorItem {
  sensorId: string;
  sensorCode: string;
  sensorName: string;
  type: string;
  parameter: string;
  unit: string;
  device: {
    name: string;
    location: string;
    connectionStatus: string;
  };
  latestReading: {
    id: string;
    value: number;
    unit: string;
    measuredAt: string;
    validityStatus: string;
  } | null;
}

interface HistoryRow {
  id: string;
  measuredAt: string;
  value: number;
  unit: string;
  validityStatus: string;
  device?: { name: string };
  sensor?: { name: string; type: string };
}

export default function TelemetryPage() {
  const [latest, setLatest] = useState<LatestSensorItem[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [latestRes, histRes] = await Promise.all([
        apiGet<LatestSensorItem[]>('/telemetry/latest'),
        apiGet<HistoryRow[]>('/telemetry/history?page=1&limit=30'),
      ]);
      setLatest(latestRes.data ?? []);
      setHistory(histRes.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data telemetri');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <AppShell title="Monitoring Telemetri">
      <div className="space-y-6">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <div className="flex justify-between items-center">
          <h3 className="text-sm font-bold text-slate-900">
            Pembacaan Sensor Terbaru
          </h3>
          <button
            onClick={load}
            className="px-3 py-1.5 rounded-lg bg-[#0c2444] text-white text-xs font-semibold cursor-pointer"
          >
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {loading ? (
            <p className="text-sm text-slate-500">Memuat...</p>
          ) : latest.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada sensor aktif.</p>
          ) : (
            latest.map((item) => (
              <div
                key={item.sensorId}
                className="bg-white rounded-xl border border-slate-200 p-4"
              >
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <p className="text-sm font-bold">{item.sensorName}</p>
                    <p className="text-xs text-slate-500">
                      {item.device.name} • {item.device.location}
                    </p>
                  </div>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100">
                    {item.device.connectionStatus}
                  </span>
                </div>
                <p className="text-2xl font-extrabold text-[#0c2444] mt-3">
                  {item.latestReading
                    ? `${item.latestReading.value} ${item.latestReading.unit}`
                    : 'Belum ada data'}
                </p>
                {item.latestReading && (
                  <p className="text-xs text-slate-500 mt-1">
                    {new Date(item.latestReading.measuredAt).toLocaleString('id-ID')} •{' '}
                    {item.latestReading.validityStatus}
                  </p>
                )}
              </div>
            ))
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">
              Riwayat Telemetri Terbaru
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Perangkat</th>
                  <th className="px-4 py-3">Sensor</th>
                  <th className="px-4 py-3">Nilai</th>
                  <th className="px-4 py-3">Validitas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      Belum ada riwayat telemetri.
                    </td>
                  </tr>
                ) : (
                  history.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {new Date(row.measuredAt).toLocaleString('id-ID')}
                      </td>
                      <td className="px-4 py-2.5 font-medium">
                        {row.device?.name ?? '-'}
                      </td>
                      <td className="px-4 py-2.5">{row.sensor?.name ?? '-'}</td>
                      <td className="px-4 py-2.5 font-bold">
                        {row.value} {row.unit}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-semibold">
                        {row.validityStatus}
                      </td>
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
