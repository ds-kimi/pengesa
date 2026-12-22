import { cookies } from 'next/headers';
import { setUser } from 'pengesa/next';
import { one } from '../db/open';
import { isPassword, isSigned, sign } from './secrets';

export interface Person {
  id: number;
  name: string;
  role: 'reception' | 'doctor' | 'patient';
  clinic_id: number;
  patient_id: number | null;
}

const secret = () => {
  const value = process.env.SESSION_SECRET;
  if (!value) throw new Error('SESSION_SECRET is not set');
  return value;
};

export async function signIn(email: string, password: string): Promise<boolean> {
  const user = one<{ id: number; password: string }>(
    'SELECT id, password FROM users WHERE email = ?',
    email,
  );
  if (!user || !isPassword(password, user.password)) return false;
  const value = `${user.id}.${sign(String(user.id), secret())}`;
  (await cookies()).set('session', value, { httpOnly: true, sameSite: 'lax', path: '/' });
  return true;
}

export async function whoIsIt(): Promise<Person | undefined> {
  const [id = '', signature = ''] = ((await cookies()).get('session')?.value ?? '').split('.');
  if (!id || !isSigned(id, signature, secret())) return undefined;
  const person = one<Person>(
    'SELECT id, name, role, clinic_id, patient_id FROM users WHERE id = ?',
    Number(id),
  );
  if (person) await setUser({ id: person.id });
  return person;
}

/** The person signed in, when they have one of these roles. */
export async function only(...roles: Array<Person['role']>): Promise<Person | undefined> {
  const person = await whoIsIt();
  return person && roles.includes(person.role) ? person : undefined;
}
