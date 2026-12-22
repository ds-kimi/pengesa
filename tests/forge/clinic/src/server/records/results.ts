import { one, run } from '../db/open';

export function resultByCode(code: string): { summary: string } | undefined {
  return one<{ summary: string }>('SELECT summary FROM results WHERE code = ?', code);
}

export function addResult(patientId: number, code: string, summary: string): void {
  run('INSERT INTO results (patient_id, code, summary) VALUES (?, ?, ?)', patientId, code, summary);
}
