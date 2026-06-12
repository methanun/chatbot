'use client';

import { useState, FormEvent } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.message ?? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง');
        return;
      }

      router.push('/dashboard');
    } catch {
      setError('เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-6">
      <div className="bg-white rounded-[20px] border border-black/5 shadow-card p-10 w-full max-w-[420px]">

        {/* Logo */}
        <div className="flex items-center gap-2.5 mb-7">
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
            <rect width="28" height="28" rx="8" fill="#4FA2FF" />
            <path
              d="M7 9.5C7 8.67 7.67 8 8.5 8h11c.83 0 1.5.67 1.5 1.5v7c0 .83-.67 1.5-1.5 1.5H16l-2.5 2.5L11 18H8.5C7.67 18 7 17.33 7 16.5v-7Z"
              fill="white"
            />
          </svg>
          <span className="text-xl font-bold text-[#0F172A] tracking-tight">ChatBot</span>
        </div>

        <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight mb-1.5">
          ยินดีต้อนรับกลับ
        </h1>
        <p className="text-sm text-[#64748B] leading-relaxed mb-7">
          เข้าสู่ระบบเพื่อจัดการบทสนทนา
        </p>

        <form onSubmit={handleSubmit} className="flex flex-col gap-[18px]" noValidate>

          {/* Email */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-semibold text-[#0F172A]" htmlFor="email">
              อีเมล
            </label>
            <input
              id="email"
              type="email"
              className="w-full rounded-xl border border-[#E5E7EB] px-4 py-3 text-sm text-[#0F172A] bg-white outline-none transition-all duration-[250ms] placeholder:text-[#CBD5E1] focus:border-[#4FA2FF] focus:shadow-focus"
              placeholder="admin@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>

          {/* Password */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[13px] font-semibold text-[#0F172A]" htmlFor="password">
                รหัสผ่าน
              </label>
              <a
                href="/forgot-password"
                className="text-xs font-medium text-[#4FA2FF] hover:text-[#2E6FD8] transition-colors duration-200"
              >
                ลืมรหัสผ่าน?
              </a>
            </div>
            <input
              id="password"
              type="password"
              className="w-full rounded-xl border border-[#E5E7EB] px-4 py-3 text-sm text-[#0F172A] bg-white outline-none transition-all duration-[250ms] placeholder:text-[#CBD5E1] focus:border-[#4FA2FF] focus:shadow-focus"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>

          {/* Error */}
          {error && (
            <div
              className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-[10px] px-3.5 py-2.5 text-[13px] text-red-600 leading-snug"
              role="alert"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0">
                <circle cx="8" cy="8" r="7" stroke="#EF4444" strokeWidth="1.5" />
                <path d="M8 5v3.5M8 11h.01" stroke="#EF4444" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
              {error}
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            className="flex items-center justify-center gap-2 w-full rounded-xl font-semibold py-[13px] px-5 text-sm bg-[#4FA2FF] text-white border-none cursor-pointer transition-all duration-[250ms] mt-1 enabled:hover:bg-[#2E6FD8] enabled:hover:-translate-y-px enabled:hover:shadow-btn enabled:active:translate-y-0 enabled:active:shadow-none disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading && (
              <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" aria-hidden="true" />
            )}
            {loading ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}
          </button>

        </form>
      </div>
    </main>
  );
}
