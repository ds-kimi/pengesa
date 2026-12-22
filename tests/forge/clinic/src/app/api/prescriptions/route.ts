import { isPatientOf } from '@/server/records/patients';
import { prescribe, prescriptionsBy } from '@/server/records/prescriptions';
import { bodyOf, refuse } from '@/server/reply';
import { only } from '@/server/session/session';

interface Prescription {
  patientId: number;
  doctorId: number;
  drug: string;
}

export async function GET() {
  const doctor = await only('doctor');
  return doctor ? Response.json(prescriptionsBy(doctor.id)) : refuse(403, 'doctors only');
}

export async function POST(request: Request) {
  const doctor = await only('doctor');
  if (!doctor) return refuse(403, 'doctors only');
  const { patientId, doctorId = doctor.id, drug } = await bodyOf<Prescription>(request);
  if (!drug || !isPatientOf(doctor.clinic_id, Number(patientId)))
    return refuse(400, 'a patient and a drug are needed');
  prescribe(Number(patientId), Number(doctorId), String(drug));
  return Response.json({ saved: true }, { status: 201 });
}
