'use client';

import { useState, useMemo } from 'react';

type Period = 'today' | '3d' | '7d' | '30d' | 'custom';

interface PeriodOption {
  key: Period;
  label: string;
}

const PERIOD_OPTIONS: PeriodOption[] = [
  { key: 'today', label: 'Today' },
  { key: '3d', label: '3 วัน' },
  { key: '7d', label: '7 วัน' },
  { key: '30d', label: '1 เดือน' },
  { key: 'custom', label: 'กำหนดเอง' },
];

const MOCK_DATA: Record<Exclude<Period, 'custom'>, {
  conversations: string;
  conversationsChange: string;
  conversationsPositive: boolean;
  activeUsers: string;
  activeUsersChange: string;
  activeUsersPositive: boolean;
  messages: string;
  messagesLabel: string;
  messagesChange: string;
  messagesPositive: boolean;
  responseRate: string;
  responseRateChange: string;
  responseRatePositive: boolean;
  platformCounts: number[];
}> = {
  today: {
    conversations: '89', conversationsChange: '+8% vs yesterday', conversationsPositive: true,
    activeUsers: '34', activeUsersChange: '+12% vs yesterday', activeUsersPositive: true,
    messages: '89', messagesLabel: 'Messages Today', messagesChange: '-3% vs yesterday', messagesPositive: false,
    responseRate: '94.2%', responseRateChange: '+1.4% vs yesterday', responseRatePositive: true,
    platformCounts: [40, 27, 16, 6],
  },
  '3d': {
    conversations: '247', conversationsChange: '+6% vs prev 3 days', conversationsPositive: true,
    activeUsers: '98', activeUsersChange: '+4% vs prev 3 days', activeUsersPositive: true,
    messages: '247', messagesLabel: 'Messages (3 days)', messagesChange: '+6% vs prev 3 days', messagesPositive: true,
    responseRate: '93.8%', responseRateChange: '-0.4% vs prev 3 days', responseRatePositive: false,
    platformCounts: [111, 74, 44, 18],
  },
  '7d': {
    conversations: '601', conversationsChange: '+10% vs prev 7 days', conversationsPositive: true,
    activeUsers: '215', activeUsersChange: '+7% vs prev 7 days', activeUsersPositive: true,
    messages: '601', messagesLabel: 'Messages (7 days)', messagesChange: '+10% vs prev 7 days', messagesPositive: true,
    responseRate: '93.5%', responseRateChange: '-0.7% vs prev 7 days', responseRatePositive: false,
    platformCounts: [270, 180, 108, 43],
  },
  '30d': {
    conversations: '1,284', conversationsChange: '+12% vs last month', conversationsPositive: true,
    activeUsers: '342', activeUsersChange: '+5% vs last month', activeUsersPositive: true,
    messages: '1,284', messagesLabel: 'Messages (30 days)', messagesChange: '+12% vs last month', messagesPositive: true,
    responseRate: '94.2%', responseRateChange: '+1.4% vs last month', responseRatePositive: true,
    platformCounts: [578, 386, 231, 89],
  },
};

const recentConversations = [
  { platform: 'LINE', platformColor: 'bg-green-500', user: 'สมชาย ใจดี', lastMsg: 'สวัสดีครับ ต้องการสอบถามเรื่องสินค้า', time: '2 min ago', status: 'active' },
  { platform: 'Facebook', platformColor: 'bg-blue-600', user: 'John Smith', lastMsg: 'Hello, I have a question about my order', time: '5 min ago', status: 'active' },
  { platform: 'Instagram', platformColor: 'bg-pink-500', user: '@user_thai123', lastMsg: 'ขอบคุณมากนะครับ', time: '8 min ago', status: 'resolved' },
  { platform: 'LINE', platformColor: 'bg-green-500', user: 'นิดา วงษ์สวาท', lastMsg: 'ราคาเท่าไหร่ครับ มีส่วนลดไหม', time: '12 min ago', status: 'active' },
  { platform: 'Facebook', platformColor: 'bg-blue-600', user: 'Mary Johnson', lastMsg: 'What are your business hours?', time: '15 min ago', status: 'resolved' },
  { platform: 'TikTok', platformColor: 'bg-gray-800', user: '@tiktoker_th', lastMsg: 'สนใจสินค้าตัวนี้มากเลยครับ', time: '20 min ago', status: 'active' },
];

const platformNames = ['LINE', 'Facebook', 'Instagram', 'TikTok'];
const platformColors = ['bg-green-500', 'bg-blue-600', 'bg-pink-500', 'bg-gray-800'];

function CalendarIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className={className}>
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" strokeLinecap="round" />
      <line x1="8" y1="2" x2="8" y2="6" strokeLinecap="round" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  );
}

export default function DashboardPage() {
  const [period, setPeriod] = useState<Period>('today');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const today = new Date().toLocaleDateString('th-TH', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const data = useMemo(() => {
    const key = period === 'custom' ? '30d' : period;
    return MOCK_DATA[key];
  }, [period]);

  const platforms = useMemo(() => {
    const total = data.platformCounts.reduce((a, b) => a + b, 0);
    return platformNames.map((name, i) => ({
      name,
      count: data.platformCounts[i],
      pct: Math.round((data.platformCounts[i] / total) * 100),
      color: platformColors[i],
    }));
  }, [data]);

  const stats = [
    {
      label: 'Total Conversations',
      value: data.conversations,
      change: data.conversationsChange,
      positive: data.conversationsPositive,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-5 h-5 text-primary">
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
        </svg>
      ),
    },
    {
      label: 'Active Users',
      value: data.activeUsers,
      change: data.activeUsersChange,
      positive: data.activeUsersPositive,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-5 h-5 text-primary">
          <path strokeLinecap="round" strokeLinejoin="round" d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
        </svg>
      ),
    },
    {
      label: data.messagesLabel,
      value: data.messages,
      change: data.messagesChange,
      positive: data.messagesPositive,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-5 h-5 text-primary">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      label: 'Response Rate',
      value: data.responseRate,
      change: data.responseRateChange,
      positive: data.responseRatePositive,
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="w-5 h-5 text-primary">
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
  ];

  const totalConversations = data.platformCounts.reduce((a, b) => a + b, 0).toLocaleString();

  return (
    <div className="p-8 max-w-[1200px]">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-brand-text">Dashboard</h1>
          <p className="text-sm text-brand-muted mt-1">{today}</p>
        </div>

        {/* Period filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-white border border-brand-border rounded-xl p-1 gap-0.5">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                onClick={() => setPeriod(opt.key)}
                className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition-all duration-150 ${
                  period === opt.key
                    ? 'bg-primary text-white shadow-btn'
                    : 'text-brand-muted hover:text-brand-text hover:bg-[#F8FAFC]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {period === 'custom' && (
            <div className="flex items-center gap-2 bg-white border border-brand-border rounded-xl px-3 py-1.5">
              <CalendarIcon className="w-4 h-4 text-brand-muted shrink-0" />
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="text-[13px] text-brand-text outline-none bg-transparent w-[130px]"
              />
              <span className="text-brand-muted text-[13px]">—</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="text-[13px] text-brand-text outline-none bg-transparent w-[130px]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
        {stats.map((s) => (
          <div key={s.label} className="bg-white rounded-[16px] border border-black/5 shadow-card p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="w-10 h-10 rounded-xl bg-primary-soft flex items-center justify-center">
                {s.icon}
              </div>
            </div>
            <div className="text-2xl font-bold text-brand-text mb-1">{s.value}</div>
            <div className="text-sm text-brand-muted mb-1">{s.label}</div>
            <div className={`text-xs font-medium ${s.positive ? 'text-emerald-500' : 'text-red-400'}`}>
              {s.change}
            </div>
          </div>
        ))}
      </div>

      {/* Content row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Recent Conversations */}
        <div className="xl:col-span-2 bg-white rounded-[16px] border border-black/5 shadow-card">
          <div className="px-6 py-4 border-b border-brand-border flex items-center justify-between">
            <h2 className="text-sm font-semibold text-brand-text">Recent Conversations</h2>
            <span className="text-xs text-brand-muted">Mock data</span>
          </div>
          <div className="divide-y divide-brand-border">
            {recentConversations.map((c, i) => (
              <div key={i} className="px-6 py-3.5 flex items-center gap-4 hover:bg-[#F8FAFC] transition-colors">
                <div className={`w-2 h-2 rounded-full ${c.platformColor} shrink-0`} />
                <div className="w-16 shrink-0">
                  <span className="text-[11px] font-semibold text-brand-muted">{c.platform}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-medium text-brand-text truncate">{c.user}</p>
                  <p className="text-[12px] text-brand-muted truncate">{c.lastMsg}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] text-brand-muted">{c.time}</p>
                  <span className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full mt-0.5 ${
                    c.status === 'active'
                      ? 'bg-emerald-50 text-emerald-600'
                      : 'bg-gray-100 text-gray-400'
                  }`}>
                    {c.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Platform Breakdown */}
        <div className="bg-white rounded-[16px] border border-black/5 shadow-card">
          <div className="px-6 py-4 border-b border-brand-border">
            <h2 className="text-sm font-semibold text-brand-text">Platform Breakdown</h2>
            <p className="text-xs text-brand-muted mt-0.5">Total {totalConversations} conversations</p>
          </div>
          <div className="p-6 space-y-5">
            {platforms.map((p) => (
              <div key={p.name}>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2">
                    <div className={`w-2.5 h-2.5 rounded-full ${p.color}`} />
                    <span className="text-[13px] font-medium text-brand-text">{p.name}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[13px] font-semibold text-brand-text">{p.count.toLocaleString()}</span>
                    <span className="text-[11px] text-brand-muted ml-1">({p.pct}%)</span>
                  </div>
                </div>
                <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${p.color} transition-all duration-500`}
                    style={{ width: `${p.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Mini stats */}
          <div className="px-6 pb-6 pt-2 grid grid-cols-2 gap-3">
            <div className="bg-[#F8FAFC] rounded-xl p-3 text-center">
              <p className="text-lg font-bold text-brand-text">24</p>
              <p className="text-[11px] text-brand-muted">Avg / day</p>
            </div>
            <div className="bg-[#F8FAFC] rounded-xl p-3 text-center">
              <p className="text-lg font-bold text-brand-text">3.2m</p>
              <p className="text-[11px] text-brand-muted">Avg response</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
