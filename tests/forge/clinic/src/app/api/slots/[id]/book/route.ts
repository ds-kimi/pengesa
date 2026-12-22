import { takeSlot } from '@/server/desk/bookings';
import { type Params, refuse } from '@/server/reply';
import { only } from '@/server/session/session';

export async function POST(_request: Request, { params }: Params<'id'>) {
  const patient = await only('patient');
  if (!patient?.patient_id) return refuse(403, 'patients only');
  const taken = takeSlot(Number((await params).id), patient.clinic_id, patient.patient_id);
  return taken ? Response.json({ booked: true }) : refuse(409, 'not free');
}
