import {
  type AiFetch,
  type HttpRequest,
  type Prompt,
  type Provider,
  SECRET_HEADERS,
} from './types.ts';

/** A model slower than this is given up on; a CLI user is waiting. */
const TIMEOUT_MS = 120_000;

/** The request as `--dry-run` prints it: exactly what would be sent, keys masked. */
export function describeRequest(request: HttpRequest): string {
  const headers = Object.entries(request.headers)
    .map(([name, value]) => `${name}: ${SECRET_HEADERS.has(name) ? '[your key]' : value}`)
    .join('\n');
  return `POST ${request.url}\n${headers}\n\n${JSON.stringify(request.body, null, 2)}\n`;
}

/** Sends the prompt and returns the model's text. Errors name the provider and status. */
export async function send(
  provider: Provider,
  prompt: Prompt,
  fetch: AiFetch,
  timeoutMs: number = TIMEOUT_MS,
): Promise<string> {
  const request = provider.build(prompt);
  const res = await fetch(request.url, {
    method: 'POST',
    headers: request.headers,
    body: JSON.stringify(request.body),
    ...({ signal: AbortSignal.timeout(timeoutMs) } as object),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    throw new Error(`${provider.name} answered HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return provider.read(await res.json());
}

// A loop rather than `/\/+$/`, which backtracks quadratically on a long run
// of slashes followed by anything else.
/** `url` without its trailing slashes. */
export function trimSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}
