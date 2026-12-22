import { many } from '../db/open';

/** Names of the staff of a clinic, with one more detail: `phone`, `email` or `role`. */
export function directory(clinicId: number, detail: string) {
  return many(
    `SELECT name, ${detail} AS detail FROM users WHERE clinic_id = ? AND role <> 'patient'`,
    clinicId,
  );
}
