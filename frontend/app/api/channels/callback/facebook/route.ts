import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const code = searchParams.get('code');
  const channelId = searchParams.get('state');
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? '';

  if (!code || !channelId) {
    return NextResponse.redirect(`${appUrl}/channels?error=oauth_failed`);
  }

  const oauthRes = await fetch(`${appUrl}/api/channels/${channelId}/oauth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      redirect_uri: `${appUrl}/api/channels/callback/facebook`,
      platform: 'facebook',
    }),
  });

  console.log(oauthRes);

  if (!oauthRes.ok) {
    return NextResponse.redirect(`${appUrl}/channels?error=oauth_failed`);
  }

  return NextResponse.redirect(`${appUrl}/channels?connected=1`);
}
