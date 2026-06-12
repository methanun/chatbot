'use client';

import { useState } from 'react';

type RoleName = 'chief_admin' | 'admin' | 'agent';

interface User {
  id: number;
  email: string;
  full_name: string;
  role_id: number;
  role_name: RoleName;
  role_display: string;
  is_active: boolean;
  created_at: string;
}

const ROLES = [
  { id: 1, name: 'chief_admin' as RoleName, display: 'Chief Admin' },
  { id: 2, name: 'admin' as RoleName, display: 'Admin' },
  { id: 3, name: 'agent' as RoleName, display: 'Agent' },
];

const ASSIGNABLE_ROLES = ROLES.filter((r) => r.name !== 'chief_admin');

const roleBadge: Record<RoleName, string> = {
  chief_admin: 'bg-purple-100 text-purple-700',
  admin: 'bg-blue-100 text-blue-700',
  agent: 'bg-emerald-100 text-emerald-700',
};

const initialUsers: User[] = [
  { id: 1, email: 'admin@example.com', full_name: 'Chief Admin', role_id: 1, role_name: 'chief_admin', role_display: 'Chief Admin', is_active: true, created_at: '2024-01-15' },
  { id: 2, email: 'manager@company.com', full_name: 'สมชาย จัดการ', role_id: 2, role_name: 'admin', role_display: 'Admin', is_active: true, created_at: '2024-02-01' },
  { id: 3, email: 'agent1@company.com', full_name: 'นิดา ตอบแชท', role_id: 3, role_name: 'agent', role_display: 'Agent', is_active: true, created_at: '2024-02-15' },
  { id: 4, email: 'agent2@company.com', full_name: 'วิชัย ดูแล', role_id: 3, role_name: 'agent', role_display: 'Agent', is_active: false, created_at: '2024-03-01' },
];

const emptyForm = { email: '', full_name: '', role_id: 3, password: '' };

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>(initialUsers);
  const [showModal, setShowModal] = useState(false);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState('');

  const filtered = users.filter((u) => {
    const q = search.toLowerCase();
    const matchSearch = !q || u.email.toLowerCase().includes(q) || u.full_name.toLowerCase().includes(q);
    const matchRole = !filterRole || u.role_name === filterRole;
    return matchSearch && matchRole;
  });

  function openAdd() {
    setEditUser(null);
    setForm(emptyForm);
    setShowModal(true);
  }

  function openEdit(u: User) {
    setEditUser(u);
    setForm({ email: u.email, full_name: u.full_name, role_id: u.role_id, password: '' });
    setShowModal(true);
  }

  function handleSave() {
    if (!form.email) return;

    if (editUser) {
      const role = ROLES.find((r) => r.id === form.role_id)!;
      setUsers((prev) =>
        prev.map((u) =>
          u.id === editUser.id
            ? { ...u, email: form.email, full_name: form.full_name, role_id: form.role_id, role_name: role.name, role_display: role.display }
            : u
        )
      );
    } else {
      const role = ROLES.find((r) => r.id === form.role_id)!;
      const newUser: User = {
        id: Date.now(),
        email: form.email,
        full_name: form.full_name,
        role_id: form.role_id,
        role_name: role.name,
        role_display: role.display,
        is_active: true,
        created_at: new Date().toISOString().slice(0, 10),
      };
      setUsers((prev) => [...prev, newUser]);
    }
    setShowModal(false);
  }

  function handleDelete(id: number) {
    if (!confirm('ต้องการลบ user นี้ใช่หรือไม่?')) return;
    setUsers((prev) => prev.filter((u) => u.id !== id));
  }

  function toggleActive(id: number) {
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, is_active: !u.is_active } : u)));
  }

  return (
    <div className="p-8 max-w-[1100px]">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-brand-text">Users</h1>
          <p className="text-sm text-brand-muted mt-1">{users.length} users total</p>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center gap-2 bg-primary text-white text-sm font-semibold px-4 py-2.5 rounded-xl hover:bg-primary-hover transition-all duration-200 shadow-btn hover:-translate-y-px active:translate-y-0"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          Add User
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-5">
        <div className="relative flex-1 max-w-xs">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-brand-muted">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            placeholder="Search by email or name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 text-sm border border-brand-border rounded-xl bg-white outline-none focus:border-primary focus:shadow-focus transition-all duration-200"
          />
        </div>
        <select
          value={filterRole}
          onChange={(e) => setFilterRole(e.target.value)}
          className="px-3 py-2.5 text-sm border border-brand-border rounded-xl bg-white outline-none focus:border-primary focus:shadow-focus transition-all duration-200 text-brand-muted"
        >
          <option value="">All Roles</option>
          {ROLES.map((r) => (
            <option key={r.id} value={r.name}>{r.display}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-[16px] border border-black/5 shadow-card overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-brand-border">
              <th className="text-left px-6 py-3.5 text-[11px] font-semibold text-brand-muted uppercase tracking-wider">User</th>
              <th className="text-left px-6 py-3.5 text-[11px] font-semibold text-brand-muted uppercase tracking-wider">Role</th>
              <th className="text-left px-6 py-3.5 text-[11px] font-semibold text-brand-muted uppercase tracking-wider">Status</th>
              <th className="text-left px-6 py-3.5 text-[11px] font-semibold text-brand-muted uppercase tracking-wider">Created</th>
              <th className="px-6 py-3.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-border">
            {filtered.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-10 text-center text-sm text-brand-muted">No users found</td>
              </tr>
            )}
            {filtered.map((u) => (
              <tr key={u.id} className="hover:bg-[#F8FAFC] transition-colors">
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-primary-soft flex items-center justify-center text-primary text-sm font-bold shrink-0">
                      {u.email[0].toUpperCase()}
                    </div>
                    <div>
                      <p className="text-[13px] font-semibold text-brand-text">{u.full_name || '—'}</p>
                      <p className="text-[12px] text-brand-muted">{u.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <span className={`inline-block text-[11px] font-semibold px-2.5 py-1 rounded-full ${roleBadge[u.role_name]}`}>
                    {u.role_display}
                  </span>
                </td>
                <td className="px-6 py-4">
                  <button
                    onClick={() => toggleActive(u.id)}
                    className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full transition-all ${
                      u.is_active ? 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100' : 'bg-gray-100 text-gray-400 hover:bg-gray-200'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${u.is_active ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                    {u.is_active ? 'Active' : 'Inactive'}
                  </button>
                </td>
                <td className="px-6 py-4 text-[12px] text-brand-muted">{u.created_at}</td>
                <td className="px-6 py-4">
                  <div className="flex items-center gap-2 justify-end">
                    <button
                      onClick={() => openEdit(u)}
                      className="p-1.5 rounded-lg text-brand-muted hover:text-primary hover:bg-primary-soft transition-all"
                      title="Edit"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-4 h-4">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                    <button
                      onClick={() => handleDelete(u.id)}
                      className="p-1.5 rounded-lg text-brand-muted hover:text-red-500 hover:bg-red-50 transition-all"
                      title="Delete"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-4 h-4">
                        <polyline points="3 6 5 6 21 6" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m5 0V4a1 1 0 011-1h2a1 1 0 011 1v2" />
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4">
          <div className="bg-white rounded-[20px] border border-black/5 shadow-card w-full max-w-[440px] p-8">
            <h2 className="text-lg font-bold text-brand-text mb-6">
              {editUser ? 'Edit User' : 'Add User'}
            </h2>

            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[13px] font-semibold text-brand-text">Email *</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="user@example.com"
                  disabled={!!editUser}
                  className="w-full rounded-xl border border-brand-border px-4 py-3 text-sm text-brand-text bg-white outline-none transition-all duration-200 focus:border-primary focus:shadow-focus disabled:bg-[#F8FAFC] disabled:text-brand-muted"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[13px] font-semibold text-brand-text">Full Name</label>
                <input
                  type="text"
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  placeholder="ชื่อ-นามสกุล"
                  className="w-full rounded-xl border border-brand-border px-4 py-3 text-sm text-brand-text bg-white outline-none transition-all duration-200 focus:border-primary focus:shadow-focus"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[13px] font-semibold text-brand-text">Role</label>
                {editUser?.role_name === 'chief_admin' ? (
                  <div className="w-full rounded-xl border border-brand-border px-4 py-3 text-sm bg-[#F8FAFC] text-brand-muted flex items-center justify-between">
                    <span>Chief Admin</span>
                    <span className="text-[11px] text-brand-muted">ไม่สามารถเปลี่ยนได้</span>
                  </div>
                ) : (
                  <select
                    value={form.role_id}
                    onChange={(e) => setForm({ ...form, role_id: Number(e.target.value) })}
                    className="w-full rounded-xl border border-brand-border px-4 py-3 text-sm text-brand-text bg-white outline-none transition-all duration-200 focus:border-primary focus:shadow-focus"
                  >
                    {ASSIGNABLE_ROLES.map((r) => (
                      <option key={r.id} value={r.id}>{r.display}</option>
                    ))}
                  </select>
                )}
              </div>

              {!editUser && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-brand-text">Password *</label>
                  <input
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder="Min 8 characters"
                    className="w-full rounded-xl border border-brand-border px-4 py-3 text-sm text-brand-text bg-white outline-none transition-all duration-200 focus:border-primary focus:shadow-focus"
                  />
                </div>
              )}
            </div>

            <div className="flex gap-3 mt-7">
              <button
                onClick={() => setShowModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-brand-border text-sm font-semibold text-brand-muted hover:bg-[#F8FAFC] transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={!form.email || (!editUser && form.password.length < 8)}
                className="flex-1 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary-hover transition-all shadow-btn hover:-translate-y-px active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {editUser ? 'Save Changes' : 'Create User'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
