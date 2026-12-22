import { setTarget, targetOf } from '@/server/desk/notify';
import { bodyOf, refuse } from '@/server/reply';
import { only } from '@/server/session/session';

export async function GET() {
  const staff = await only('reception');
  return staff ? Response.json(targetOf(staff.clinic_id)) : refuse(403, 'reception only');
}

export async function PUT(request: Request) {
  const staff = await only('reception');
  if (!staff) return refuse(403, 'reception only');
  const { host, port } = await bodyOf<{ host: string; port: number }>(request);
  setTarget(staff.clinic_id, String(host), Number(port ?? 80));
  return Response.json({ saved: true });
}
