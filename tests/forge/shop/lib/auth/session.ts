import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { setUser } from 'pengesa/next';
import { db } from '../db/client';

export interface User {
  id: number;
  email: string;
  name: string;
  phone: string | null;
  role: string;
  credit_cents: number;
}

export async function startSession(userId: number): Promise<void> {
  const token = randomBytes(24).toString('hex');
  db().prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, userId);
  (await cookies()).set('sid', token, { httpOnly: true, sameSite: 'lax', path: '/' });
}

/** The signed-in user, or undefined. */
export async function currentUser(): Promise<User | undefined> {
  const token = (await cookies()).get('sid')?.value;
  if (!token) return undefined;
  const user = db()
    .prepare(
      `SELECT u.id, u.email, u.name, u.phone, u.role, u.credit_cents
       FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`,
    )
    .get(token) as User | undefined;
  if (user) await setUser({ id: user.id });
  return user;
}

/** The signed-in member of the support team, or undefined. */
export async function currentStaff(): Promise<User | undefined> {
  const user = await currentUser();
  return user?.role === 'support' ? user : undefined;
}
