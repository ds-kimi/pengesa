import { patientsOf } from '@/server/records/patients';
import { refuse } from '@/server/reply';
import { only } from '@/server/session/session';

export async function GET(request: Request) {
  const staff = await only('reception', 'doctor');
  if (!staff) return refuse(403, 'staff only');
  const query = new URL(request.url).searchParams;
  const limit = Number(query.get('limit') ?? 50);
  return Response.json(patientsOf(staff.clinic_id, query.get('name') ?? '', limit));
}
