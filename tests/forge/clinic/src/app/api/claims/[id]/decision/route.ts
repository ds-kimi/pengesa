import { decideClaim } from '@/server/desk/claims';
import { bodyOf, type Params, refuse } from '@/server/reply';
import { only } from '@/server/session/session';

export async function POST(request: Request, { params }: Params<'id'>) {
  const staff = await only('reception');
  if (!staff) return refuse(403, 'reception only');
  const { status } = await bodyOf<{ status: string }>(request);
  if (status !== 'approved' && status !== 'refused') return refuse(400, 'approved or refused');
  const decided = decideClaim(Number((await params).id), staff.clinic_id, status);
  return decided ? Response.json({ status }) : refuse(404, 'no open claim');
}
