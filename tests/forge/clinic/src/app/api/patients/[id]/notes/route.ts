import { addNote, isPatientOf } from '@/server/records/patients';
import { bodyOf, type Params, refuse } from '@/server/reply';
import { only } from '@/server/session/session';

export async function POST(request: Request, { params }: Params<'id'>) {
  const staff = await only('reception', 'doctor');
  if (!staff) return refuse(403, 'staff only');
  const id = Number((await params).id);
  if (!isPatientOf(staff.clinic_id, id)) return refuse(404, 'no such patient');
  const { body } = await bodyOf<{ body: string }>(request);
  addNote(id, staff.id, String(body));
  return Response.json({ saved: true }, { status: 201 });
}
