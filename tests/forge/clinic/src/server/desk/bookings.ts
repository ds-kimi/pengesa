import { many, run } from '../db/open';

export interface Appointment {
  id: number;
  starts_at: string;
  reason: string;
}

export function appointmentsOf(patientId: number): Appointment[] {
  return many<Appointment>(
    'SELECT id, starts_at, reason FROM appointments WHERE patient_id = ? ORDER BY starts_at',
    patientId,
  );
}

export function moveAppointment(id: number, startsAt: string): void {
  run('UPDATE appointments SET starts_at = ? WHERE id = ?', startsAt, id);
}

export function freeSlots(clinicId: number) {
  return many(
    'SELECT id, starts_at FROM slots WHERE clinic_id = ? AND patient_id IS NULL',
    clinicId,
  );
}

/** Takes a free slot; false when somebody else has it. */
export function takeSlot(id: number, clinicId: number, patientId: number): boolean {
  const taken = run(
    'UPDATE slots SET patient_id = ? WHERE id = ? AND clinic_id = ? AND patient_id IS NULL',
    patientId,
    id,
    clinicId,
  );
  return taken === 1;
}
