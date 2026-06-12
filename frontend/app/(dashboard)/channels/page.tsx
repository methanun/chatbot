'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'next/navigation';

// ---- Types ----

type Platform = 'line' | 'facebook' | 'instagram' | 'tiktok';
type ChannelStatus = 'pending' | 'connected' | 'error';

interface Channel {
  id: number;
  name: string;
  platform: Platform;
  is_active: boolean;
  status: ChannelStatus;
  config: Record<string, string>;
  connected_at?: string;
  created_at: string;
}

// ---- Platform meta ----

const PLATFORM_META: Record<Platform, {
  label: string;
  color: string;
  iconBg: string;
  borderColor: string;
  oauthScope?: string;
  fields: { key: string; label: string; sensitive: boolean; required: boolean; placeholder: string }[];
}> = {
  line: {
    label: 'LINE',
    color: 'text-green-600',
    iconBg: 'bg-green-50',
    borderColor: 'border-green-200',
    fields: [
      { key: 'channel_secret',       label: 'Channel Secret',       sensitive: true,  required: true,  placeholder: 'Channel secret จาก LINE Developer Console' },
      { key: 'channel_access_token', label: 'Channel Access Token', sensitive: true,  required: true,  placeholder: 'Long-lived access token' },
    ],
  },
  facebook: {
    label: 'Facebook',
    color: 'text-blue-600',
    iconBg: 'bg-blue-50',
    borderColor: 'border-blue-200',
    oauthScope: 'pages_messaging,pages_read_engagement,pages_manage_metadata',
    fields: [
      { key: 'app_id',       label: 'App ID',       sensitive: false, required: true,  placeholder: 'Facebook App ID' },
      { key: 'app_secret',   label: 'App Secret',   sensitive: true,  required: true,  placeholder: 'Facebook App Secret' },
      { key: 'verify_token', label: 'Verify Token', sensitive: false, required: false, placeholder: 'กำหนดเองสำหรับ webhook verification' },
    ],
  },
  instagram: {
    label: 'Instagram',
    color: 'text-pink-600',
    iconBg: 'bg-pink-50',
    borderColor: 'border-pink-200',
    oauthScope: 'instagram_basic,instagram_manage_messages,pages_show_list',
    fields: [
      { key: 'app_id',     label: 'App ID',     sensitive: false, required: true, placeholder: 'Facebook/Instagram App ID' },
      { key: 'app_secret', label: 'App Secret', sensitive: true,  required: true, placeholder: 'Facebook/Instagram App Secret' },
    ],
  },
  tiktok: {
    label: 'TikTok',
    color: 'text-gray-800',
    iconBg: 'bg-gray-100',
    borderColor: 'border-gray-200',
    fields: [
      { key: 'app_key',    label: 'App Key',    sensitive: false, required: true, placeholder: 'TikTok App Key' },
      { key: 'app_secret', label: 'App Secret', sensitive: true,  required: true, placeholder: 'TikTok App Secret' },
    ],
  },
};

const PLATFORMS = Object.keys(PLATFORM_META) as Platform[];

// ---- Platform icons ----

function PlatformIcon({ platform, className }: { platform: Platform; className?: string }) {
  if (platform === 'line') return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/>
    </svg>
  );
  if (platform === 'facebook') return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
    </svg>
  );
  if (platform === 'instagram') return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/>
    </svg>
  );
  // TikTok
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.23 8.23 0 004.81 1.54V6.78a4.85 4.85 0 01-1.04-.09z"/>
    </svg>
  );
}

// ---- Status badge ----

function StatusBadge({ status }: { status: ChannelStatus }) {
  if (status === 'connected') return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-600">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
      Connected
    </span>
  );
  if (status === 'error') return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-red-50 text-red-500">
      <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
      Error
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-600">
      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
      Pending
    </span>
  );
}

// ---- Main Page ----

export default function ChannelsPage() {
  const searchParams = useSearchParams();
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');

  // Modal
  const [showModal, setShowModal] = useState(false);
  const [editChannel, setEditChannel] = useState<Channel | null>(null);
  const [formName, setFormName] = useState('');
  const [formPlatform, setFormPlatform] = useState<Platform>('line');
  const [formConfig, setFormConfig] = useState<Record<string, string>>({});
  const [formActive, setFormActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 3000);
  };

  const fetchChannels = useCallback(async () => {
    setLoading(true);
    const res = await fetch('/api/channels').then((r) => r.json());
    setChannels(res.channels ?? []);
    setLoading(false);
  }, []);

  useEffect(() => { fetchChannels(); }, [fetchChannels]);

  useEffect(() => {
    if (searchParams.get('connected') === '1') showToast('Channel connected successfully!');
    if (searchParams.get('error') === 'oauth_failed') showToast('OAuth connection failed. Please try again.');
  }, [searchParams]);

  function openAdd() {
    setEditChannel(null);
    setFormName('');
    setFormPlatform('line');
    setFormConfig({});
    setFormActive(true);
    setFormError('');
    setShowModal(true);
  }

  function openEdit(ch: Channel) {
    setEditChannel(ch);
    setFormName(ch.name);
    setFormPlatform(ch.platform);
    setFormConfig({ ...ch.config });
    setFormActive(ch.is_active);
    setFormError('');
    setShowModal(true);
  }

  async function handleSave() {
    if (!formName.trim()) return;

    const requiredFields = PLATFORM_META[formPlatform].fields.filter((f) => f.required);
    const missingFields = requiredFields.filter((f) => {
      const val = formConfig[f.key] ?? '';
      // when editing, sensitive fields can be blank (keeps existing value)
      if (editChannel && f.sensitive) return false;
      return val.trim() === '';
    });
    if (missingFields.length > 0) {
      setFormError(`กรุณากรอก: ${missingFields.map((f) => f.label).join(', ')}`);
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      let res: Response;
      if (editChannel) {
        res = await fetch(`/api/channels/${editChannel.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: formName, is_active: formActive, config: formConfig }),
        });
      } else {
        res = await fetch('/api/channels', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: formName, platform: formPlatform, config: formConfig }),
        });
      }
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setFormError(d.error ?? 'Something went wrong');
        return;
      }
      setShowModal(false);
      fetchChannels();
      showToast(editChannel ? 'Channel updated.' : 'Channel created.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(ch: Channel) {
    const res = await fetch(`/api/channels/${ch.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: ch.name, is_active: !ch.is_active, config: ch.config }),
    });
    if (!res.ok) { showToast('Failed to update channel'); return; }
    fetchChannels();
  }

  async function handleDelete(ch: Channel) {
    if (!confirm(`ต้องการลบ channel "${ch.name}" ใช่หรือไม่?`)) return;
    const res = await fetch(`/api/channels/${ch.id}`, { method: 'DELETE' });
    if (!res.ok) { showToast('Delete failed'); return; }
    fetchChannels();
    showToast('Channel deleted.');
  }

  function buildOAuthURL(ch: Channel): string {
    const meta = PLATFORM_META[ch.platform];
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? window.location.origin;
    const callbackPath = ch.platform === 'instagram'
      ? '/api/channels/callback/instagram'
      : '/api/channels/callback/facebook';
    const appId = ch.config['app_id'] ?? '';
    return (
      `https://www.facebook.com/v19.0/dialog/oauth` +
      `?client_id=${encodeURIComponent(appId)}` +
      `&redirect_uri=${encodeURIComponent(appUrl + callbackPath)}` +
      `&scope=${encodeURIComponent(meta.oauthScope ?? '')}` +
      `&state=${ch.id}`
    );
  }

  const currentFields = PLATFORM_META[formPlatform]?.fields ?? [];

  return (
    <div className="p-8 max-w-[1100px]">
      {/* Toast */}
      {toast && (
        <div className="fixed top-5 right-5 z-[100] bg-brand-text text-white text-sm font-medium px-4 py-3 rounded-xl shadow-card transition-all">
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-brand-text">Channels</h1>
          <p className="text-sm text-brand-muted mt-1">
            {loading ? 'Loading…' : `${channels.length} channel${channels.length !== 1 ? 's' : ''} — 1 per platform`}
          </p>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center gap-2 bg-primary text-white text-sm font-semibold px-4 py-2.5 rounded-xl hover:bg-primary-hover transition-all duration-200 shadow-btn hover:-translate-y-px active:translate-y-0"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          Add Channel
        </button>
      </div>

      {/* Info banner */}
      <div className="bg-primary-soft border border-[#C6DEFF] rounded-[14px] px-5 py-4 mb-8 flex items-start gap-3">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-5 h-5 text-primary shrink-0 mt-0.5">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" strokeLinecap="round" />
          <line x1="12" y1="16" x2="12.01" y2="16" strokeLinecap="round" />
        </svg>
        <p className="text-[13px] text-[#3B7FCC]">
          LINE และ TikTok: วาง token ได้เลย &nbsp;|&nbsp;
          Facebook และ Instagram: กรอก App ID + App Secret ก่อน แล้วกดปุ่ม <strong>Connect</strong> เพื่อ OAuth &nbsp;|&nbsp;
          Backend reload adapters จาก DB เมื่อ restart
        </p>
      </div>

      {/* Cards */}
      {loading ? (
        <p className="text-sm text-brand-muted">Loading channels…</p>
      ) : channels.length === 0 ? (
        <div className="bg-white rounded-[16px] border border-black/5 shadow-card p-12 text-center">
          <p className="text-brand-muted text-sm">ยังไม่มี channel — กด Add Channel เพื่อเริ่มต้น</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
          {channels.map((ch) => {
            const meta = PLATFORM_META[ch.platform];
            return (
              <div
                key={ch.id}
                className={`bg-white rounded-[16px] border shadow-card overflow-hidden transition-opacity ${meta.borderColor} ${ch.is_active ? '' : 'opacity-60'}`}
              >
                {/* Header */}
                <div className="px-5 pt-5 pb-4 border-b border-brand-border">
                  <div className="flex items-start justify-between mb-3">
                    <div className={`w-10 h-10 rounded-xl ${meta.iconBg} flex items-center justify-center shrink-0`}>
                      <PlatformIcon platform={ch.platform} className={`w-5 h-5 ${meta.color}`} />
                    </div>
                    <button
                      onClick={() => handleDelete(ch)}
                      className="p-1.5 rounded-lg text-brand-muted hover:text-red-500 hover:bg-red-50 transition-all"
                      title="Delete"
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-4 h-4">
                        <polyline points="3 6 5 6 21 6" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m5 0V4a1 1 0 011-1h2a1 1 0 011 1v2" />
                      </svg>
                    </button>
                  </div>
                  <p className="text-[15px] font-bold text-brand-text">{ch.name}</p>
                  <p className="text-[12px] text-brand-muted mt-0.5">{meta.label}</p>
                </div>

                {/* Config snippet */}
                <div className="px-5 py-4 space-y-1.5">
                  {meta.fields.map((f) => {
                    const val = ch.config[f.key];
                    if (!val) return null;
                    return (
                      <div key={f.key} className="flex items-center justify-between">
                        <span className="text-[11px] text-brand-muted">{f.label}</span>
                        <span className="text-[12px] font-mono text-brand-text">{val}</span>
                      </div>
                    );
                  })}
                  {ch.connected_at && (
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-brand-muted">Connected</span>
                      <span className="text-[11px] text-brand-muted">
                        {new Date(ch.connected_at).toLocaleDateString('th-TH')}
                      </span>
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="px-5 pb-5 space-y-3">
                  {(ch.platform === 'facebook' || ch.platform === 'instagram') && ch.status !== 'connected' && (
                    <a
                      href={buildOAuthURL(ch)}
                      className="block w-full text-center text-[12px] font-semibold px-3 py-2 rounded-xl bg-primary text-white hover:bg-primary-hover transition-all"
                    >
                      Connect {meta.label}
                    </a>
                  )}
                  <div className="flex items-center justify-between">
                    <StatusBadge status={ch.status} />
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(ch)}
                        className="flex items-center gap-2 group"
                        title={ch.is_active ? 'Deactivate' : 'Activate'}
                      >
                        <span className={`text-[11px] font-medium transition-colors ${ch.is_active ? 'text-brand-text' : 'text-brand-muted'}`}>
                          {ch.is_active ? 'Active' : 'Inactive'}
                        </span>
                        <div className={`w-9 h-5 rounded-full transition-colors relative ${ch.is_active ? 'bg-primary' : 'bg-gray-200'}`}>
                          <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${ch.is_active ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
                        </div>
                      </button>
                      <button
                        onClick={() => openEdit(ch)}
                        className="p-1.5 rounded-lg text-brand-muted hover:text-primary hover:bg-primary-soft transition-all"
                        title="Edit"
                      >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-4 h-4">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 backdrop-blur-sm p-4">
          <div className="bg-white rounded-[20px] border border-black/5 shadow-card w-full max-w-[480px] max-h-[90vh] overflow-y-auto p-8">
            <h2 className="text-lg font-bold text-brand-text mb-6">
              {editChannel ? `Edit — ${editChannel.name}` : 'Add Channel'}
            </h2>

            <div className="flex flex-col gap-4">
              {/* Name */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[13px] font-semibold text-brand-text">Channel Name *</label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. LINE Official Account"
                  className="w-full rounded-xl border border-brand-border px-4 py-3 text-sm text-brand-text bg-white outline-none transition-all duration-200 focus:border-primary focus:shadow-focus"
                />
              </div>

              {/* Platform (add only) */}
              {!editChannel && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-brand-text">Platform *</label>
                  <select
                    value={formPlatform}
                    onChange={(e) => {
                      setFormPlatform(e.target.value as Platform);
                      setFormConfig({});
                    }}
                    className="w-full rounded-xl border border-brand-border px-4 py-3 text-sm text-brand-text bg-white outline-none transition-all duration-200 focus:border-primary focus:shadow-focus"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>{PLATFORM_META[p].label}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Dynamic config fields */}
              {currentFields.map((f) => (
                <div key={f.key} className="flex flex-col gap-1.5">
                  <label className="text-[13px] font-semibold text-brand-text">
                    {f.label}{f.required && !editChannel && <span className="text-red-500 ml-0.5">*</span>}
                  </label>
                  <input
                    type={f.sensitive ? 'password' : 'text'}
                    value={formConfig[f.key] ?? ''}
                    onChange={(e) => setFormConfig((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    placeholder={f.sensitive && editChannel ? '(leave blank to keep existing)' : f.placeholder}
                    className="w-full rounded-xl border border-brand-border px-4 py-3 text-sm text-brand-text bg-white outline-none transition-all duration-200 focus:border-primary focus:shadow-focus"
                  />
                </div>
              ))}

              {/* OAuth note for FB/IG */}
              {(formPlatform === 'facebook' || formPlatform === 'instagram') && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-[12.5px] text-amber-700">
                  บันทึก App ID + App Secret ก่อน จากนั้นกดปุ่ม <strong>Connect {PLATFORM_META[formPlatform].label}</strong> บน card เพื่อทำ OAuth และรับ access token
                </div>
              )}

              {/* Active toggle (edit only) */}
              {editChannel && (
                <div className="flex items-center justify-between py-1">
                  <label className="text-[13px] font-semibold text-brand-text">Active</label>
                  <button
                    type="button"
                    onClick={() => setFormActive((v) => !v)}
                    className={`w-11 h-6 rounded-full transition-colors relative ${formActive ? 'bg-primary' : 'bg-gray-200'}`}
                  >
                    <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${formActive ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
                  </button>
                </div>
              )}
            </div>

            {formError && <p className="text-sm text-red-500 mt-4">{formError}</p>}

            <div className="flex gap-3 mt-7">
              <button
                onClick={() => setShowModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-brand-border text-sm font-semibold text-brand-muted hover:bg-[#F8FAFC] transition-all"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={!formName.trim() || saving}
                className="flex-1 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary-hover transition-all shadow-btn hover:-translate-y-px active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? 'Saving…' : editChannel ? 'Save Changes' : 'Create Channel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
