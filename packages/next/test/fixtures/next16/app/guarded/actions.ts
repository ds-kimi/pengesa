'use server';

import { guardAction } from 'pengesa/next';
import { z } from 'zod';
import { usersNamedUnsafe } from '@/lib/db';
import { setLastAction } from '@/lib/last-action';

export const findGuarded = guardAction(z.object({ name: z.string() }), async ({ name }) => {
  setLastAction((await usersNamedUnsafe(name)).length);
});
