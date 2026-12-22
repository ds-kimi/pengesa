import { claimsOf } from '@/server/desk/claims';
import { refuse } from '@/server/reply';
import { only } from '@/server/session/session';

export async function GET() {
  const patient = await only('patient');
  return patient?.patient_id
    ? Response.json(claimsOf(patient.patient_id))
    : refuse(403, 'patients only');
}
