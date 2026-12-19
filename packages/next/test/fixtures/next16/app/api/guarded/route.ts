import { guardRoute } from 'pengesa/next';
import { z } from 'zod';
import { usersNamedUnsafe } from '@/lib/db';

const Search = z.object({ name: z.string().max(100) });

// Vulnerable on purpose behind the guard: the guard validates the shape,
// and the sink check still stops an injection that fits the shape.
export const POST = guardRoute(
  async (_request, _context, input) => Response.json(await usersNamedUnsafe(input.name)),
  {
    schema: Search,
    rateLimit: { limit: 3, window: '1m' },
  },
);
