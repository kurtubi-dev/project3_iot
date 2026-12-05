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
  sensorId: string;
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
  const [selectedSensorId, setSelectedSensorId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [latestRes, histRes] = await Promise.all([
        apiGet<LatestSensorItem[]>('/telemetry/latest'),
        apiGet<HistoryRow[]>('/telemetry/history?page=1&limit=40'),
      ]);
      const latestData = latestRes.data ?? [];
      setLatest(latestData);
      setHistory(histRes.data ?? []);
      if (!selectedSensorId && latestData.length > 0) {
        setSelectedSensorId(latestData[0].sensorId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data telemetri');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const chartPoints = history
    .filter((h) => !selectedSensorId || h.sensorId === selectedSensorId)
    .slice(0, 20)
    .reverse();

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
              <button
                key={item.sensorId}
                type="button"
                onClick={() => setSelectedSensorId(item.sensorId)}
                className={`text-left bg-white rounded-xl border p-4 transition cursor-pointer ${
                  selectedSensorId === item.sensorId
                    ? 'border-[#0c2444] ring-1 ring-[#0c2444]'
                    : 'border-slate-200'
                }`}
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
              </button>
            ))
          )}
        </div>

        {/* Grafik Tren Telemetri */}
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-bold text-slate-900">
              Grafik Tren Pembacaan (20 Titik Terakhir)
            </h3>
            {latest.length > 0 && (
              <select
                value={selectedSensorId}
                onChange={(e) => setSelectedSensorId(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
              >
                {latest.map((s) => (
                  <option key={s.sensorId} value={s.sensorId}>
                    {s.sensorName} ({s.unit})
                  </option>
                ))}
              </select>
            )}
          </div>
          <TrendSvgChart points={chartPoints} />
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

function TrendSvgChart({ points }: { points: HistoryRow[] }) {
  if (points.length < 2) {
    return (
      <p className="text-xs text-slate-500 py-6 text-center">
        Minimal diperlukan 2 data telemetri untuk menampilkan grafik tren.
      </p>
    );
  }

  const width = 700;
  const height = 180;
  const pad = 20;
  const values = points.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal === 0 ? 1 : maxVal - minVal;

  const coords = points.map((p, idx) => {
    const x = pad + (idx / (points.length - 1)) * (width - pad * 2);
    const y =
      height - pad - ((p.value - minVal) / range) * (height - pad * 2);
    return { x, y, p };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44">
        <line
          x1={pad}
          y1={height - pad}
          x2={width - pad}
          y2={height - pad}
          stroke="#e2e8f0"
        />
        <line x1={pad} y1={pad} x2={width - pad} y2={pad} stroke="#e2e8f0" />
        <polyline
          fill="none"
          stroke="#0c2444"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
        {coords.map((c) => (
          <circle key={c.p.id} cx={c.x} cy={c.y} r="4" fill="#f59e0b">
            <title>
              {new Date(c.p.measuredAt).toLocaleString('id-ID')}: {c.p.value}{' '}
              {c.p.unit}
            </title>
          </circle>
        ))}
      </svg>
      <div className="flex justify-between text-xs text-slate-500 mt-1">
        <span>Min: {minVal}</span>
        <span>Max: {maxVal}</span>
      </div>
    </div>
  );
}
