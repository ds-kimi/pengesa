import { many, run } from '../db/open';

export function prescribe(patientId: number, doctorId: number, drug: string): void {
  run(
    'INSERT INTO prescriptions (patient_id, doctor_id, drug) VALUES (?, ?, ?)',
    patientId,
    doctorId,
    drug,
  );
}

export function prescriptionsBy(doctorId: number) {
  return many('SELECT id, patient_id, drug FROM prescriptions WHERE doctor_id = ?', doctorId);
}
