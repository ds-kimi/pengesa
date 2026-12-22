import { many, run } from '../db/open';

export interface ClaimChanges {
  note?: string;
  status?: string;
}

export function claimsOf(patientId: number) {
  return many('SELECT id, amount_cents, note, status FROM claims WHERE patient_id = ?', patientId);
}

/** Changes a claim of this patient; false when it is not theirs. */
export function changeClaim(id: number, patientId: number, changes: ClaimChanges): boolean {
  const changed = run(
    `UPDATE claims SET note = coalesce(?, note), status = coalesce(?, status)
     WHERE id = ? AND patient_id = ?`,
    changes.note ?? null,
    changes.status ?? null,
    id,
    patientId,
  );
  return changed === 1;
}

/** The decision of the reception, on a claim of a patient of its clinic. */
export function decideClaim(id: number, clinicId: number, status: 'approved' | 'refused'): boolean {
  const decided = run(
    `UPDATE claims SET status = ? WHERE id = ? AND status = 'open'
     AND patient_id IN (SELECT id FROM patients WHERE clinic_id = ?)`,
    status,
    id,
    clinicId,
  );
  return decided === 1;
}
