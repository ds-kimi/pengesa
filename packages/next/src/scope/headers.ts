import type { HeaderReader } from './types.ts';

/** Headers of nothing, for a call made outside any request. */
export const NO_HEADERS: HeaderReader = { get: () => undefined };

/**
 * Headers of the request a server action runs for. A server action gets
 * no `Request`, only its arguments; Next keeps the headers in its own
 * request store. Undefined outside Next or outside a request.
 */
export async function actionHeaders(): Promise<Headers | undefined> {
  try {
    const { headers } = await import('next/headers');
    return new Headers(await headers());
  } catch {
    return undefined;
  }
}
