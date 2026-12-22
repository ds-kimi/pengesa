import { appointmentsOf } from '@/server/desk/bookings';
import { refuse } from '@/server/reply';
import { only } from '@/server/session/session';

export async function GET() {
  const patient = await only('patient');
  if (!patient?.patient_id) return refuse(403, 'patients only');
  return Response.json(appointmentsOf(patient.patient_id));
}
