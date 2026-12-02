'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiGet, apiPatch, apiPost } from '@/lib/api';

interface DeviceRow {
  id: string;
  deviceCode: string;
  name: string;
  location: string;
  connectionStatus: string;
  isActive: boolean;
}

interface SensorRow {
  id: string;
  sensorCode: string;
  name: string;
  type: string;
  parameter: string;
  unit: string;
  isActive: boolean;
}

export default function DevicesPage() {
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [sensors, setSensors] = useState<SensorRow[]>([]);
  const [deviceCode, setDeviceCode] = useState('');
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [secretBanner, setSecretBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [dRes, sRes] = await Promise.all([
        apiGet<DeviceRow[]>('/devices?limit=50'),
        apiGet<SensorRow[]>('/sensors?limit=50'),
      ]);
      setDevices(dRes.data ?? []);
      setSensors(sRes.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat perangkat');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreateDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSecretBanner(null);
    try {
      const res = await apiPost<{ initialSecret?: string }>('/devices', {
        deviceCode,
        name,
        location,
      });
      if (res.data?.initialSecret) {
        setSecretBanner(`Device Secret (simpan sekarang): ${res.data.initialSecret}`);
      }
      setDeviceCode('');
      setName('');
      setLocation('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan device');
    }
  };

  const rotateSecret = async (id: string) => {
    setSecretBanner(null);
    try {
      const res = await apiPost<{ newSecret?: string; rawSecret?: string }>(
        `/devices/${id}/credentials/rotate`
      );
      const sec = res.data?.newSecret ?? res.data?.rawSecret;
      if (sec) setSecretBanner(`Secret Baru: ${sec}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal rotasi secret');
    }
  };

  const toggleDevice = async (d: DeviceRow) => {
    try {
      await apiPatch(`/devices/${d.id}/status`, { isActive: !d.isActive });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status');
    }
  };

  return (
    <AppShell title="Manajemen Perangkat & Sensor">
      <div className="space-y-6">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}
        {secretBanner && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-mono break-all">
            {secretBanner}
          </div>
        )}

        <form
          onSubmit={handleCreateDevice}
          className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
        >
          <h3 className="text-sm font-bold text-slate-900">Registrasi Perangkat ESP32</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Kode Device (mis. DEV-HULU-01)"
              value={deviceCode}
              onChange={(e) => setDeviceCode(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              type="text"
              required
              placeholder="Nama Perangkat"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              type="text"
              required
              placeholder="Lokasi"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#0c2444] text-white text-sm font-bold cursor-pointer"
          >
            Daftarkan Perangkat
          </button>
        </form>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="text-sm font-bold">Daftar Perangkat ({devices.length})</h3>
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Kode</th>
                <th className="px-4 py-3">Nama & Lokasi</th>
                <th className="px-4 py-3">Koneksi</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {devices.map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-2.5 font-mono text-xs">{d.deviceCode}</td>
                  <td className="px-4 py-2.5">
                    <p className="font-semibold">{d.name}</p>
                    <p className="text-xs text-slate-500">{d.location}</p>
                  </td>
                  <td className="px-4 py-2.5 text-xs font-bold">{d.connectionStatus}</td>
                  <td className="px-4 py-2.5 text-xs font-bold">
                    {d.isActive ? 'AKTIF' : 'NONAKTIF'}
                  </td>
                  <td className="px-4 py-2.5 space-x-2">
                    <button
                      onClick={() => toggleDevice(d)}
                      className="px-2.5 py-1 rounded bg-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Toggle
                    </button>
                    <button
                      onClick={() => rotateSecret(d.id)}
                      className="px-2.5 py-1 rounded bg-amber-100 text-amber-900 text-xs font-semibold cursor-pointer"
                    >
                      Rotasi Secret
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="text-sm font-bold">Daftar Sensor ({sensors.length})</h3>
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Kode</th>
                <th className="px-4 py-3">Nama</th>
                <th className="px-4 py-3">Tipe</th>
                <th className="px-4 py-3">Satuan</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sensors.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-2.5 font-mono text-xs">{s.sensorCode}</td>
                  <td className="px-4 py-2.5 font-semibold">{s.name}</td>
                  <td className="px-4 py-2.5 text-xs">{s.type}</td>
                  <td className="px-4 py-2.5 text-xs">{s.unit}</td>
                  <td className="px-4 py-2.5 text-xs font-bold">
                    {s.isActive ? 'AKTIF' : 'NONAKTIF'}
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
