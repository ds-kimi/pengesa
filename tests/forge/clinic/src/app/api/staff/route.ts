import { directory } from '@/server/desk/directory';
import { refuse } from '@/server/reply';
import { only } from '@/server/session/session';

export async function GET(request: Request) {
  const staff = await only('reception', 'doctor');
  if (!staff) return refuse(403, 'staff only');
  const detail = new URL(request.url).searchParams.get('show') ?? 'phone';
  return Response.json(directory(staff.clinic_id, detail));
}
