import { db } from '../db/client';
import { hashPassword, passwordMatches } from './password';

export interface NewAccount {
  email: string;
  name: string;
  password: string;
  role?: string;
}

export interface ProfileChanges {
  name?: string;
  phone?: string;
  creditCents?: number;
}

export function createAccount(account: NewAccount): number {
  const { email, name, password, role = 'customer' } = account;
  const result = db()
    .prepare('INSERT INTO users (email, name, password, role) VALUES (?, ?, ?, ?)')
    .run(email, name, hashPassword(password), role);
  return Number(result.lastInsertRowid);
}

export function checkLogin(email: string, password: string): number | undefined {
  const row = db().prepare('SELECT id, password FROM users WHERE email = ?').get(email) as
    | { id: number; password: string }
    | undefined;
  return row && passwordMatches(password, row.password) ? row.id : undefined;
}

export function updateProfile(userId: number, changes: ProfileChanges): void {
  db()
    .prepare(
      `UPDATE users SET name = coalesce(?, name), phone = coalesce(?, phone),
       credit_cents = coalesce(?, credit_cents) WHERE id = ?`,
    )
    .run(changes.name ?? null, changes.phone ?? null, changes.creditCents ?? null, userId);
}
