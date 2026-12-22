import type { RequestLike } from '@pengesa/core';

/** The body as far as `max` bytes, and whether there was more. */
async function readCapped(
  stream: ReadableStream<Uint8Array>,
  max: number,
): Promise<{ bytes: Uint8Array; truncated: boolean }> {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const room = max - size;
    if (value.length > room) truncated = true;
    if (room > 0) parts.push(value.subarray(0, room));
    size += Math.min(value.length, Math.max(room, 0));
    if (truncated) break;
  }
  if (truncated) void reader.cancel().catch(() => {});
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return { bytes, truncated };
}

/**
 * A Fetch `Request` as the engine reads it. The body is read from a clone,
 * so the handler that runs next still gets the whole of it. Reading stops
 * at `max` whatever the content type says: the type is the client's claim,
 * and the engine decides from the bytes whether they are text.
 *
 * A body that cannot be read (the client cut it, the platform gives no
 * clone, the application read it first) is reported to `onError` and marked incomplete. The rest is still
 * inspected: any client can break its own body, and that must not switch
 * off the checks that need only the address and the path.
 */
export async function requestLikeOf(
  request: Request,
  max: number,
  platformIp?: string,
  onError: (error: unknown) => void = () => {},
): Promise<RequestLike> {
  const head: RequestLike = {
    method: request.method,
    url: request.url,
    headers: request.headers,
    platformIp,
  };
  if (!request.body) return head;
  try {
    const { bytes, truncated } = await readCapped(request.clone().body as ReadableStream, max);
    return { ...head, body: bytes, bodyTruncated: truncated };
  } catch (error) {
    onError(error);
    return { ...head, bodyTruncated: true };
  }
}
