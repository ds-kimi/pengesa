import { bodyOf, refuse } from '@/server/reply';
import { signIn } from '@/server/session/session';

export async function POST(request: Request) {
  const { email, password } = await bodyOf<{ email: string; password: string }>(request);
  if (!(await signIn(String(email), String(password))))
    return refuse(401, 'wrong email or password');
  return Response.json({ ok: true });
}
