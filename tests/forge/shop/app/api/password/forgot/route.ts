import { sendResetLink } from '@/lib/auth/reset';
import { readJson } from '@/lib/http';

export async function POST(request: Request) {
  const { email } = await readJson<{ email: string }>(request);
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  await sendResetLink(String(email), `https://${host}`);
  return Response.json({ sent: true });
}
