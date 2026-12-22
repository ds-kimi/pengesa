import { PengesaError } from '../../errors.ts';
import { web } from '../../web.ts';

/** The part of `fetch` the store uses. */
export type UpstashFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: unknown },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export interface UpstashStoreOptions {
  /** REST URL of the database (`UPSTASH_REDIS_REST_URL`). */
  url: string;
  /** REST token (`UPSTASH_REDIS_REST_TOKEN`). */
  token: string;
  /** Prefix of every key pengesa writes. Default `pengesa:rl:`. */
  prefix?: string;
  /** Default: the runtime's `fetch`. */
  fetch?: UpstashFetch;
}

// A loop rather than `/\/+$/`, which backtracks quadratically on a long run
// of slashes followed by anything else.
function trimSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

/** Every counted request waits for the answer: past this it goes on uncounted. */
const TIMEOUT_MS = 2_000;

type Command = (string | number)[];

/** Sends commands in one `/pipeline` request and returns their results in order. */
export async function pipeline(
  options: UpstashStoreOptions,
  commands: Command[],
): Promise<unknown[]> {
  const send = options.fetch ?? (web.fetch as UpstashFetch);
  const res = await send(`${trimSlashes(options.url)}/pipeline`, {
    method: 'POST',
    headers: { authorization: `Bearer ${options.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(commands),
    signal: web.AbortSignal?.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new PengesaError('PENGESA_STORE', `Upstash answered ${res.status}`);
  const replies = (await res.json()) as { result?: unknown; error?: string }[];
  const failed = replies.find((reply) => reply.error !== undefined);
  if (failed) throw new PengesaError('PENGESA_STORE', `Upstash: ${failed.error}`);
  return replies.map((reply) => reply.result);
}
