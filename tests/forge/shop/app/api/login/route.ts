import { checkLogin } from '@/lib/auth/accounts';
import { startSession } from '@/lib/auth/session';
import { fail, readJson } from '@/lib/http';

export async function POST(request: Request) {
  const { email, password } = await readJson<{ email: string; password: string }>(request);
  const id = checkLogin(String(email), String(password));
  if (id === undefined) return fail(401, 'wrong email or password');
  await startSession(id);
  return Response.json({ id });
}
