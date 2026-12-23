import {
  type AiFetch,
  type HttpRequest,
  type Prompt,
  type Provider,
  SECRET_HEADERS,
} from './types.ts';

/** A model that thinks about 200 events takes minutes. Node's `fetch` gives up by itself at five. */
const TIMEOUT_MS = 290_000;

/** The request as `--dry-run` prints it: exactly what would be sent, keys masked. */
export function describeRequest(request: HttpRequest): string {
  const headers = Object.entries(request.headers)
    .map(([name, value]) => `${name}: ${SECRET_HEADERS.has(name) ? '[your key]' : value}`)
    .join('\n');
  return `POST ${request.url}\n${headers}\n\n${JSON.stringify(request.body, null, 2)}\n`;
}

/** `fetch failed` alone says neither where nor why, and a local model that is not started is common. */
function unreachable(provider: Provider, url: string, error: unknown): Error {
  const { message, cause } = error as Error & { cause?: { code?: string; message?: string } };
  const why = cause?.message || cause?.code;
  const host = URL.canParse(url) ? new URL(url).origin : url;
  return new Error(
    `${provider.name} at ${host} cannot be reached: ${message}${why ? ` (${why})` : ''}`,
  );
}

/** Sends the prompt and returns the model's text. Errors name the provider and status. */
export async function send(provider: Provider, prompt: Prompt, fetch: AiFetch): Promise<string> {
  const request = provider.build(prompt);
  const res = await fetch(request.url, {
    method: 'POST',
    headers: request.headers,
    body: JSON.stringify(request.body),
    // `fetch` takes `x-api-key` and the body along to the host of a redirect.
    redirect: 'error',
    ...({ signal: AbortSignal.timeout(TIMEOUT_MS) } as object),
  }).catch((error: unknown) => {
    throw unreachable(provider, request.url, error);
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    throw new Error(`${provider.name} answered HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  const answer = await res.json().catch((error: unknown) => {
    throw new Error(`${provider.name} answered with something that is not JSON: ${String(error)}`);
  });
  return provider.read(answer);
}

// A loop rather than `/\/+$/`, which backtracks quadratically on a long run
// of slashes followed by anything else.
/** `url` without its trailing slashes. */
export function trimSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}
