import { retryOf } from '@pengesa/core';
import type { GuardSession } from '../../scope/types.ts';

/** Work on the store. One that is down is reported, and the call runs uncounted. */
export async function tolerant<T>(
  session: GuardSession,
  work: () => T | Promise<T>,
): Promise<T | undefined> {
  try {
    return await work();
  } catch (error) {
    session.onError?.(error);
    return undefined;
  }
}

/**
 * Whether what the call threw is a failure. The limit's own refusal is not,
 * nor is Next's `redirect()`: it throws to end an action that went well, and
 * a sign-in that ends so would lock its own user out.
 */
export function isFailure(error: unknown): boolean {
  const { digest } = (error ?? {}) as { digest?: unknown };
  return !retryOf(error) && !String(digest).startsWith('NEXT_REDIRECT');
}
