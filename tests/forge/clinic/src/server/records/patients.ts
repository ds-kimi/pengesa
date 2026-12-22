import { many, one, run } from '../db/open';

export interface Patient {
  id: number;
  clinic_id: number;
  name: string;
  birth_date: string;
  record: string;
}

export function patientsOf(clinicId: number, name: string, limit: number): Patient[] {
  return many<Patient>(
    'SELECT id, name, birth_date FROM patients WHERE clinic_id = ? AND name LIKE ? ORDER BY id LIMIT ?',
    clinicId,
    `%${name}%`,
    limit,
  );
}

export function patientFile(id: number): Patient | undefined {
  return one<Patient>('SELECT * FROM patients WHERE id = ?', id);
}

export function isPatientOf(clinicId: number, id: number): boolean {
  return one('SELECT 1 FROM patients WHERE id = ? AND clinic_id = ?', id, clinicId) !== undefined;
}

export function addNote(patientId: number, authorId: number, body: string): void {
  run(
    'INSERT INTO notes (patient_id, author_id, body) VALUES (?, ?, ?)',
    patientId,
    authorId,
    body,
  );
}
