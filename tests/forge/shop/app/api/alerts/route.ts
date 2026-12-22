import { currentUser } from '@/lib/auth/session';
import { fail, readJson } from '@/lib/http';
import { addAlert, alertsOf } from '@/lib/store/alerts';

export async function GET() {
  const user = await currentUser();
  return user ? Response.json(alertsOf(user.id)) : fail(401, 'sign in first');
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return fail(401, 'sign in first');
  const { term } = await readJson<{ term: string }>(request);
  if (!term) return fail(400, 'a term is needed');
  addAlert(user.id, String(term));
  return Response.json({ saved: true }, { status: 201 });
}
