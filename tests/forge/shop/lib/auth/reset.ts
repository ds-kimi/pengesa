import { randomBytes } from 'node:crypto';
import { db } from '../db/client';
import { sendMail } from '../store/mail';

/** Mails a link to choose a new password. Says nothing when the address is unknown. */
export async function sendResetLink(email: string, origin: string): Promise<void> {
  const user = db().prepare('SELECT id FROM users WHERE email = ?').get(email) as
    | { id: number }
    | undefined;
  if (!user) return;
  const token = randomBytes(24).toString('hex');
  db().prepare('INSERT INTO password_resets (token, user_id) VALUES (?, ?)').run(token, user.id);
  await sendMail(email, 'Choose a new password', `${origin}/reset?token=${token}`);
}
