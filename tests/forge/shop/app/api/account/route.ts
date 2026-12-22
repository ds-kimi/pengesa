import { type ProfileChanges, updateProfile } from '@/lib/auth/accounts';
import { currentUser } from '@/lib/auth/session';
import { fail, readJson } from '@/lib/http';

export async function GET() {
  const user = await currentUser();
  return user ? Response.json(user) : fail(401, 'sign in first');
}

export async function PATCH(request: Request) {
  const user = await currentUser();
  if (!user) return fail(401, 'sign in first');
  updateProfile(user.id, await readJson<ProfileChanges>(request));
  return Response.json({ saved: true });
}
