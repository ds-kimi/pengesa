import { type ClaimChanges, changeClaim } from '@/server/desk/claims';
import { bodyOf, type Params, refuse } from '@/server/reply';
import { only } from '@/server/session/session';

export async function PATCH(request: Request, { params }: Params<'id'>) {
  const patient = await only('patient');
  if (!patient?.patient_id) return refuse(403, 'patients only');
  const changes = await bodyOf<ClaimChanges>(request);
  const changed = changeClaim(Number((await params).id), patient.patient_id, changes);
  return changed ? Response.json({ saved: true }) : refuse(404, 'no such claim');
}
