import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const digest = (password: string, salt: string) => scryptSync(password, salt, 32);

export function hashPassword(password: string): string {
  const salt = randomBytes(8).toString('hex');
  return `${salt}:${digest(password, salt).toString('hex')}`;
}

export function passwordMatches(password: string, stored: string): boolean {
  const [salt = '', hash = ''] = stored.split(':');
  return timingSafeEqual(digest(password, salt), Buffer.from(hash, 'hex'));
}
