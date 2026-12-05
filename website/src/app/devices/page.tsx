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

  // Form Device
  const [deviceCode, setDeviceCode] = useState('');
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');

  // Form Sensor
  const [sensorDeviceId, setSensorDeviceId] = useState('');
  const [sensorCode, setSensorCode] = useState('');
  const [sensorName, setSensorName] = useState('');
  const [sensorType, setSensorType] = useState<'WATER_LEVEL' | 'RAINFALL'>('WATER_LEVEL');

  // Form Gate
  const [gateDeviceId, setGateDeviceId] = useState('');
  const [gateCode, setGateCode] = useState('');
  const [gateName, setGateName] = useState('');
  const [gateLocation, setGateLocation] = useState('');

  const [secretBanner, setSecretBanner] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const [dRes, sRes] = await Promise.all([
        apiGet<DeviceRow[]>('/devices?limit=50'),
        apiGet<SensorRow[]>('/sensors?limit=50'),
      ]);
      const devList = dRes.data ?? [];
      setDevices(devList);
      setSensors(sRes.data ?? []);
      if (devList.length > 0) {
        if (!sensorDeviceId) setSensorDeviceId(devList[0].id);
        if (!gateDeviceId) setGateDeviceId(devList[0].id);
      }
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
    setMessage(null);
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
      setMessage('Perangkat berhasil didaftarkan.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan device');
    }
  };

  const handleCreateSensor = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiPost('/sensors', {
        deviceId: sensorDeviceId,
        sensorCode,
        name: sensorName,
        type: sensorType,
        parameter: sensorType === 'RAINFALL' ? 'rainfall_rate' : 'water_level',
        unit: sensorType === 'RAINFALL' ? 'mm/h' : 'cm',
      });
      setSensorCode('');
      setSensorName('');
      setMessage('Sensor berhasil didaftarkan.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan sensor');
    }
  };

  const handleCreateGate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiPost('/gates', {
        deviceId: gateDeviceId,
        gateCode,
        name: gateName,
        location: gateLocation,
      });
      setGateCode('');
      setGateName('');
      setGateLocation('');
      setMessage('Pintu irigasi (Gate) berhasil didaftarkan.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mendaftarkan pintu irigasi');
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

  const pushConfig = async (id: string) => {
    setError(null);
    setMessage(null);
    const intervalStr = window.prompt('Interval telemetri (detik, 5–3600):', '30');
    if (intervalStr === null) return;
    try {
      const res = await apiPost<{ published: boolean }>(`/devices/${id}/config`, {
        telemetryIntervalSeconds: Number(intervalStr) || 30,
      });
      setMessage(
        res.data.published
          ? 'Konfigurasi berhasil dipublish ke MQTT broker.'
          : 'Konfigurasi dicatat (MQTT sedang nonaktif/offline).'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim konfigurasi');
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
    <AppShell title="Manajemen Perangkat, Sensor & Pintu">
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
        {secretBanner && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-mono break-all">
            {secretBanner}
          </div>
        )}

        {/* Form 1: Device */}
        <form
          onSubmit={handleCreateDevice}
          className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
        >
          <h3 className="text-sm font-bold text-slate-900">1. Registrasi Perangkat ESP32</h3>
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

        {/* Form 2 & 3: Sensor & Gate */}
        {devices.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={handleCreateSensor}
              className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-slate-900">2. Registrasi Sensor</h3>
              <select
                value={sensorDeviceId}
                onChange={(e) => setSensorDeviceId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.deviceCode} — {d.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Kode Sensor (SNS-01)"
                  value={sensorCode}
                  onChange={(e) => setSensorCode(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <select
                  value={sensorType}
                  onChange={(e) =>
                    setSensorType(e.target.value as 'WATER_LEVEL' | 'RAINFALL')
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                >
                  <option value="WATER_LEVEL">WATER_LEVEL (cm)</option>
                  <option value="RAINFALL">RAINFALL (mm/h)</option>
                </select>
              </div>
              <input
                type="text"
                required
                placeholder="Nama Sensor"
                value={sensorName}
                onChange={(e) => setSensorName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#0c2444] text-white text-sm font-bold cursor-pointer"
              >
                Daftarkan Sensor
              </button>
            </form>

            <form
              onSubmit={handleCreateGate}
              className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
            >
              <h3 className="text-sm font-bold text-slate-900">3. Registrasi Pintu Irigasi</h3>
              <select
                value={gateDeviceId}
                onChange={(e) => setGateDeviceId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.deviceCode} — {d.name}
                  </option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Kode Pintu (GATE-01)"
                  value={gateCode}
                  onChange={(e) => setGateCode(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Nama Pintu"
                  value={gateName}
                  onChange={(e) => setGateName(e.target.value)}
                  className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <input
                type="text"
                required
                placeholder="Lokasi Pintu"
                value={gateLocation}
                onChange={(e) => setGateLocation(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#0c2444] text-white text-sm font-bold cursor-pointer"
              >
                Daftarkan Pintu
              </button>
            </form>
          </div>
        )}

        {/* Tabel Devices */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200">
            <h3 className="text-sm font-bold">Daftar Perangkat ({devices.length})</h3>
          </div>
          <div className="overflow-x-auto">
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
                    <td className="px-4 py-2.5 space-x-2 whitespace-nowrap">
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
                      <button
                        onClick={() => pushConfig(d.id)}
                        className="px-2.5 py-1 rounded bg-sky-100 text-sky-900 text-xs font-semibold cursor-pointer"
                      >
                        Push Config
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Tabel Sensors */}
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
