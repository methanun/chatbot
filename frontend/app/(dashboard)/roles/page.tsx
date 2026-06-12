'use client';

import { useState, useEffect, useCallback } from 'react';

// ---- Types ----

interface Permission {
  id: number;
  module: string;
  action: string;
}

interface Role {
  id: number;
  name: string;
  display_name: string;
  description: string;
  is_system: boolean;
  permissions: Permission[];
}

// ---- Constants ----

const PERMISSION_MODULES: { key: string; label: string; hasManage: boolean }[] = [
  { key: 'analytics',       label: 'Dashboard / Analytics', hasManage: false },
  { key: 'conversations',   label: 'Conversations',          hasManage: true  },
  { key: 'users',           label: 'Users',                  hasManage: true  },
  { key: 'roles',           label: 'Roles',                  hasManage: true  },
  { key: 'ai_config',       label: 'AI Config',              hasManage: true  },
  { key: 'platform_config', label: 'Platform Config',        hasManage: true  },
];

const ROLE_COLORS: Record<string, { badge: string; iconBg: string; iconColor: string; border: string }> = {
  chief_admin: { badge: 'bg-purple-100 text-purple-700', iconBg: 'bg-purple-50', iconColor: 'text-purple-500', border: 'border-purple-200' },
  admin:       { badge: 'bg-blue-100 text-blue-700',     iconBg: 'bg-blue-50',   iconColor: 'text-primary',    border: 'border-blue-200'   },
  agent:       { badge: 'bg-emerald-100 text-emerald-700', iconBg: 'bg-emerald-50', iconColor: 'text-emerald-600', border: 'border-emerald-200' },
};

const DEFAULT_COLORS = { badge: 'bg-gray-100 text-gray-600', iconBg: 'bg-gray-50', iconColor: 'text-gray-500', border: 'border-gray-200' };

// ---- Icons ----

function ShieldIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className={`w-3.5 h-3.5 shrink-0 ${className ?? ''}`}>
      <polyline points="20 6 9 17 4 12" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ---- Helpers ----

function slugify(text: string): string {
  return text.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
}

function getPermSet(role: Role): Set<string> {
  return new Set(role.permissions.map((p) => `${p.module}:${p.action}`));
}

// ---- Empty form state ----

type PermState = Record<string, { view: boolean; manage: boolean }>;

function emptyPermState(): PermState {
  return Object.fromEntries(PERMISSION_MODULES.map((m) => [m.key, { view: false, manage: false }]));
}

function permStateFromRole(role: Role, allPerms: Permission[]): PermState {
  const has = getPermSet(role);
  return Object.fromEntries(
    PERMISSION_MODULES.map((m) => [
      m.key,
      { view: has.has(`${m.key}:view`), manage: has.has(`${m.key}:manage`) },
    ])
  );
}

function permIDsFromState(state: PermState, allPerms: Permission[]): number[] {
  const ids: number[] = [];
  for (const [mod, { view, manage }] of Object.entries(state)) {
    if (view) {
      const p = allPerms.find((p) => p.module === mod && p.action === 'view');
      if (p) ids.push(p.id);
    }
    if (manage) {
      const p = allPerms.find((p) => p.module === mod && p.action === 'manage');
      if (p) ids.push(p.id);
    }
  }
  return ids;
}

// ---- Main Page ----

export default function RolesPage() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [allPerms, setAllPerms] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editRole, setEditRole] = useState<Role | null>(null);
  const [viewRole, setViewRole] = useState<Role | null>(null);

  // Form state
  const [formDisplay, setFormDisplay] = useState('');
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formPerms, setFormPerms] = useState<PermState>(emptyPermState());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchData = useCallback(async () => {
    setLoading(true);
    const [rolesRes, permsRes] = await Promise.all([
      fetch('/api/roles').then((r) => r.json()),
      fetch('/api/permissions').then((r) => r.json()),
    ]);
    setRoles(rolesRes.roles ?? []);
    setAllPerms(permsRes.permissions ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  function openAdd() {
    setEditRole(null);
    setFormDisplay('');
    setFormName('');
    setFormDesc('');
    setFormPerms(emptyPermState());
    setError('');
    setShowModal(true);
  }

  function openEdit(role: Role) {
    setEditRole(role);
    setFormDisplay(role.display_name);
    setFormName(role.name);
    setFormDesc(role.description);
    setFormPerms(permStateFromRole(role, allPerms));
    setError('');
    setShowModal(true);
  }

  function openView(role: Role) {
    setViewRole(role);
  }

  function handleDisplayChange(val: string) {
    setFormDisplay(val);
    if (!editRole) setFormName(slugify(val));
  }

  function togglePerm(moduleKey: string, action: 'view' | 'manage') {
    setFormPerms((prev) => {
      const cur = { ...prev[moduleKey] };
      if (action === 'view') {
        cur.view = !cur.view;
        if (!cur.view) cur.manage = false; // manage requires view
      } else {
        cur.manage = !cur.manage;
        if (cur.manage) cur.view = true; // auto-enable view
      }
      return { ...prev, [moduleKey]: cur };
    });
  }

  async function handleSave() {
    if (!formDisplay.trim() || (!editRole && !formName.trim())) return;
    setSaving(true);
    setError('');

    const permIDs = permIDsFromState(formPerms, allPerms);

    try {
      let res: Response;
      if (editRole) {
        res = await fetch(`/api/roles/${editRole.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ display_name: formDisplay, description: formDesc, permission_ids: permIDs }),
        });
      } else {
        res = await fetch('/api/roles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: formName, display_name: formDisplay, description: formDesc, permission_ids: permIDs }),
        });
      }

      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error ?? 'Something went wrong');
        return;
      }

      setShowModal(false);
      fetchData();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(role: Role) {
    if (!confirm(`ต้องการลบ role "${role.display_name}" ใช่หรือไม่?`)) return;
    const res = await fetch(`/api/roles/${role.id}`, { method: 'DELETE' });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      alert(d.error ?? 'Delete failed');
      return;
    }
    fetchData();
  }

  const isFormValid = formDisplay.trim() !== '' && (!!editRole || formName.trim() !== '');

  return (
    <div className="p-8 max-w-[1100px]">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-brand-text">Roles</h1>
          <p className="text-sm text-brand-muted mt-1">
            {loading ? 'Loading…' : `${roles.length} roles — 3 system roles are fixed`}
          </p>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center gap-2 bg-primary text-white text-sm font-semibold px-4 py-2.5 rounded-xl hover:bg-primary-hover transition-all duration-200 shadow-btn hover:-translate-y-px active:translate-y-0"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          New Role
        </button>
      </div>

      {/* Role hierarchy note */}
      <div className="bg-primary-soft border border-[#C6DEFF] rounded-[14px] px-5 py-4 mb-8 flex items-start gap-3">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-5 h-5 text-primary shrink-0 mt-0.5">
          <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" strokeLinecap="round" />
          <line x1="12" y1="16" x2="12.01" y2="16" strokeLinecap="round" />
        </svg>
        <div>
          <p className="text-sm font-semibold text-primary">Role Hierarchy</p>
          <p className="text-[13px] text-[#3B7FCC] mt-0.5">
            Chief Admin &gt; Admin &gt; Agent — system roles are immutable.
            Custom roles can be created with any combination of module permissions.
          </p>
        </div>
      </div>

      {/* Role cards */}
      {loading ? (
        <div className="text-sm text-brand-muted">Loading roles…</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {roles.map((role) => {
            const colors = ROLE_COLORS[role.name] ?? DEFAULT_COLORS;
            const permSet = getPermSet(role);
            return (
              <div
                key={role.id}
                className={`bg-white rounded-[16px] border shadow-card overflow-hidden ${colors.border}`}
              >
                {/* Card header */}
                <div className="px-6 pt-6 pb-5 border-b border-brand-border">
                  <div className="flex items-start justify-between mb-4">
                    <div className={`w-11 h-11 rounded-xl ${colors.iconBg} flex items-center justify-center`}>
                      <ShieldIcon className={`w-5 h-5 ${colors.iconColor}`} />
                    </div>
                    <div className="flex items-center gap-2">
                      {role.is_system && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">
                          System
                        </span>
                      )}
                      <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${colors.badge}`}>
                        {role.permissions.length} perms
                      </span>
                    </div>
                  </div>
                  <h3 className="text-base font-bold text-brand-text">{role.display_name}</h3>
                  <p className="text-[12.5px] text-brand-muted mt-1 leading-relaxed">{role.description || '—'}</p>
                </div>

                {/* Permissions summary */}
                <div className="px-6 py-5">
                  <p className="text-[10px] font-semibold text-brand-muted uppercase tracking-widest mb-3">Permissions</p>
                  <div className="space-y-1.5">
                    {PERMISSION_MODULES.map((m) => {
                      const hasView   = permSet.has(`${m.key}:view`);
                      const hasManage = permSet.has(`${m.key}:manage`);
                      if (!hasView && !hasManage) return null;
                      return (
                        <div key={m.key} className="flex items-center gap-2">
                          <CheckIcon className={colors.iconColor} />
                          <span className="text-[12.5px] text-brand-text">{m.label}</span>
                          {hasManage && (
                            <span className="ml-auto text-[10px] font-semibold text-brand-muted">view + manage</span>
                          )}
                        </div>
                      );
                    })}
                    {role.permissions.length === 0 && (
                      <p className="text-[12px] text-brand-muted italic">No permissions assigned</p>
                    )}
                  </div>
                </div>

                {/* Footer */}
                <div className="px-6 pb-5">
                  <div className="bg-[#F8FAFC] rounded-xl px-4 py-3 flex items-center justify-between">
                    <span className="text-[12px] text-brand-muted font-mono">{role.name}</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openView(role)}
                        className="p-1.5 rounded-lg text-brand-muted hover:text-primary hover:bg-primary-soft transition-all"
                        title="View details"
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-4 h-4">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      </button>
                      {!role.is_system && (
                        <>
                          <button
                            onClick={() => openEdit(role)}
                            className="p-1.5 rounded-lg text-brand-muted hover:text-primary hover:bg-primary-soft transition-all"
                            title="Edit"
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-4 h-4">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            </svg>
                          </button>
                          <button
                            onClick={() => handleDelete(role)}
                            className="p-1.5 rounded-lg text-brand-muted hover:text-red-500 hover:bg-red-50 transition-all"
                            title="Delete"
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-4 h-4">
                              <polyline points="3 6 5 6 21 6" />
                              <path strokeLinecap="round" strokeLinejoin="round" d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m5 0V4a1 1 0 011-1h2a1 1 0 011 1v2" />
                            </svg>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4">
          <div className="bg-white rounded-[20px] border border-black/5 shadow-card w-full max-w-[520px] max-h-[90vh] overflow-y-auto p-8">
            <h2 className="text-lg font-bold text-brand-text mb-6">
              {editRole ? `Edit Role: ${editRole.display_name}` : 'Create Role'}
            </h2>

            <div className="flex flex-col gap-4 mb-6">
              <div className="flex flex-col gap-1.5">
                <label className="text-[13px] font-semibold text-brand-text">Display Name *</label>
                <input
                  type="text"
                  value={formDisplay}
                  onChange={(e) => handleDisplayChange(e.target.value)}
                  placeholder="e.g. Support Agent"
                  className="w-full rounded-xl border border-brand-border px-4 py-3 text-sm text-brand-text bg-white outline-none transition-all duration-200 focus:border-primary focus:shadow-focus"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[13px] font-semibold text-brand-text">Role Key *</label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(slugify(e.target.value))}
                  placeholder="support_agent"
                  disabled={!!editRole}
                  className="w-full rounded-xl border border-brand-border px-4 py-3 text-sm font-mono text-brand-text bg-white outline-none transition-all duration-200 focus:border-primary focus:shadow-focus disabled:bg-[#F8FAFC] disabled:text-brand-muted"
                />
                {!editRole && (
                  <p className="text-[11px] text-brand-muted">ตัวพิมพ์เล็ก, ขีดล่างเท่านั้น — auto-fill จาก display name</p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[13px] font-semibold text-brand-text">Description</label>
                <input
                  type="text"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Brief description of this role"
                  className="w-full rounded-xl border border-brand-border px-4 py-3 text-sm text-brand-text bg-white outline-none transition-all duration-200 focus:border-primary focus:shadow-focus"
                />
              </div>
            </div>

            {/* Permission grid */}
            <div className="mb-7">
              <p className="text-[13px] font-semibold text-brand-text mb-3">Permissions</p>
              <div className="rounded-xl border border-brand-border overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-brand-border">
                      <th className="text-left px-4 py-2.5 text-[11px] font-semibold text-brand-muted uppercase tracking-wider">Module</th>
                      <th className="text-center px-4 py-2.5 text-[11px] font-semibold text-brand-muted uppercase tracking-wider w-20">View</th>
                      <th className="text-center px-4 py-2.5 text-[11px] font-semibold text-brand-muted uppercase tracking-wider w-20">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-border">
                    {PERMISSION_MODULES.map((m) => (
                      <tr key={m.key} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="px-4 py-3 text-[13px] text-brand-text">{m.label}</td>
                        <td className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={formPerms[m.key]?.view ?? false}
                            onChange={() => togglePerm(m.key, 'view')}
                            className="w-4 h-4 rounded accent-primary cursor-pointer"
                          />
                        </td>
                        <td className="px-4 py-3 text-center">
                          {m.hasManage ? (
                            <input
                              type="checkbox"
                              checked={formPerms[m.key]?.manage ?? false}
                              onChange={() => togglePerm(m.key, 'manage')}
                              disabled={!formPerms[m.key]?.view}
                              className="w-4 h-4 rounded accent-primary cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            />
                          ) : (
                            <span className="text-[11px] text-brand-muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[11px] text-brand-muted mt-2">Manage จะเปิดใช้ได้เมื่อ View ถูกเลือก</p>
            </div>

            {error && (
              <p className="text-sm text-red-500 mb-4">{error}</p>
            )}

            <div className="flex gap-3">
              <button
                onClick={() => setShowModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-brand-border text-sm font-semibold text-brand-muted hover:bg-[#F8FAFC] transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={!isFormValid || saving}
                className="flex-1 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary-hover transition-all shadow-btn hover:-translate-y-px active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? 'Saving…' : editRole ? 'Save Changes' : 'Create Role'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View Detail Modal (system roles) */}
      {viewRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4">
          <div className="bg-white rounded-[20px] border border-black/5 shadow-card w-full max-w-[480px] p-8">
            <div className="flex items-start justify-between mb-6">
              <div>
                <h2 className="text-lg font-bold text-brand-text">{viewRole.display_name}</h2>
                <p className="text-[12px] font-mono text-brand-muted mt-0.5">{viewRole.name}</p>
              </div>
              {viewRole.is_system && (
                <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-gray-500">
                  System Role
                </span>
              )}
            </div>
            {viewRole.description && (
              <p className="text-[13px] text-brand-muted mb-5">{viewRole.description}</p>
            )}

            <p className="text-[11px] font-semibold text-brand-muted uppercase tracking-widest mb-3">Permissions</p>
            <div className="rounded-xl border border-brand-border overflow-hidden mb-6">
              <table className="w-full">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-brand-border">
                    <th className="text-left px-4 py-2.5 text-[11px] font-semibold text-brand-muted uppercase tracking-wider">Module</th>
                    <th className="text-center px-4 py-2.5 text-[11px] font-semibold text-brand-muted uppercase tracking-wider w-16">View</th>
                    <th className="text-center px-4 py-2.5 text-[11px] font-semibold text-brand-muted uppercase tracking-wider w-16">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-border">
                  {PERMISSION_MODULES.map((m) => {
                    const permSet = getPermSet(viewRole);
                    return (
                      <tr key={m.key}>
                        <td className="px-4 py-2.5 text-[13px] text-brand-text">{m.label}</td>
                        <td className="px-4 py-2.5 text-center">
                          {permSet.has(`${m.key}:view`) ? (
                            <CheckIcon className="text-emerald-500 inline-block" />
                          ) : (
                            <span className="text-brand-muted text-[12px]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {m.hasManage ? (
                            permSet.has(`${m.key}:manage`) ? (
                              <CheckIcon className="text-emerald-500 inline-block" />
                            ) : (
                              <span className="text-brand-muted text-[12px]">—</span>
                            )
                          ) : (
                            <span className="text-brand-muted text-[12px]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <button
              onClick={() => setViewRole(null)}
              className="w-full py-2.5 rounded-xl border border-brand-border text-sm font-semibold text-brand-muted hover:bg-[#F8FAFC] transition-all"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
