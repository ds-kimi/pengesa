'use server';

import { usersNamedUnsafe } from '@/lib/db';
import { setLastAction } from '@/lib/last-action';

export async function findUsers(formData: FormData): Promise<void> {
  const users = await usersNamedUnsafe(String(formData.get('name') ?? ''));
  setLastAction(users.length);
}
