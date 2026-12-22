import { patientFile } from '@/server/records/patients';
import { type Params, refuse } from '@/server/reply';
import { only } from '@/server/session/session';

export async function GET(_request: Request, { params }: Params<'id'>) {
  if (!(await only('reception', 'doctor'))) return refuse(403, 'staff only');
  const file = patientFile(Number((await params).id));
  return file ? Response.json(file) : refuse(404, 'no such patient');
}
