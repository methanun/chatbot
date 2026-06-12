import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import Sidebar from '@/components/sidebar';

function decodeJWTEmail(token: string): string {
  try {
    const part = token.split('.')[1];
    // base64url → base64 (pad to multiple of 4, replace url-safe chars)
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(
      part.length + (4 - (part.length % 4)) % 4, '='
    );
    const payload = JSON.parse(Buffer.from(base64, 'base64').toString('utf-8'));
    return payload.email ?? '';
  } catch {
    return '';
  }
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const token = cookies().get('auth_token')?.value;
  if (!token) redirect('/login');

  const email = decodeJWTEmail(token);

  return (
    <div className="flex min-h-screen bg-[#F8FAFC]">
      <Sidebar email={email} />
      <main className="flex-1 min-w-0 overflow-auto">
        {children}
      </main>
    </div>
  );
}
