import { createAccount, type NewAccount } from '@/lib/auth/accounts';
import { startSession } from '@/lib/auth/session';
import { fail, readJson } from '@/lib/http';

export async function POST(request: Request) {
  const { email, name, password, ...rest } = await readJson<NewAccount>(request);
  if (!email || !name || !password) return fail(400, 'email, name and password are needed');
  const id = createAccount({ ...rest, email, name, password });
  await startSession(id);
  return Response.json({ id }, { status: 201 });
}
