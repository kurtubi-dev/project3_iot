'use client';

import React, { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { apiGet, apiPatch, apiPost } from '@/lib/api';

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
}

export default function UsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState('PETUGAS_LAPANGAN');
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await apiGet<UserRow[]>('/users?limit=50');
      setUsers(res.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengguna');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInviteToken(null);
    try {
      const res = await apiPost<{ inviteToken: string }>('/users/invitations', {
        email: inviteEmail,
        name: inviteName,
        role: inviteRole,
      });
      setInviteToken(res.data.inviteToken);
      setInviteEmail('');
      setInviteName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat undangan');
    }
  };

  const toggleStatus = async (u: UserRow) => {
    const nextStatus = u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await apiPatch(`/users/${u.id}/status`, { status: nextStatus });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status');
    }
  };

  const revokeSessions = async (id: string) => {
    try {
      await apiPost(`/users/${id}/revoke-sessions`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mencabut sesi');
    }
  };

  return (
    <AppShell title="Manajemen Pengguna & Undangan">
      <div className="space-y-6">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <form
          onSubmit={handleInvite}
          className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900">Buat Undangan Pengguna</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Nama Lengkap"
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <input
              type="email"
              required
              placeholder="Email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="PETUGAS_LAPANGAN">PETUGAS_LAPANGAN</option>
              <option value="PENGELOLA">PENGELOLA</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#0c2444] text-white text-sm font-bold cursor-pointer"
          >
            Kirim Undangan
          </button>

          {inviteToken && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs break-all">
              <strong>Invite Token:</strong> {inviteToken}
            </div>
          )}
        </form>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Nama</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-2.5 font-semibold">{u.name}</td>
                  <td className="px-4 py-2.5">{u.email}</td>
                  <td className="px-4 py-2.5 text-xs font-bold">{u.role}</td>
                  <td className="px-4 py-2.5 text-xs font-bold">{u.status}</td>
                  <td className="px-4 py-2.5 space-x-2">
                    <button
                      onClick={() => toggleStatus(u)}
                      className="px-2.5 py-1 rounded bg-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      {u.status === 'ACTIVE' ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                    <button
                      onClick={() => revokeSessions(u.id)}
                      className="px-2.5 py-1 rounded bg-red-100 text-red-700 text-xs font-semibold cursor-pointer"
                    >
                      Revoke Sesi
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
