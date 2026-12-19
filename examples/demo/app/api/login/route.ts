import { passwordMatches } from '@/lib/shop/queries';

// Nothing here counts attempts: the rate limit in `lib/pengesa-config.ts`
// is the only thing between a password list and the admin account.
export async function POST(request: Request) {
  const { email, password } = (await request.json()) as { email?: string; password?: string };
  if (passwordMatches(String(email), String(password))) return Response.json({ ok: true });
  return Response.json({ ok: false }, { status: 401 });
}
