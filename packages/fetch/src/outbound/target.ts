import type { NormalizedRequest } from '@pengesa/core';

export interface Target {
  host: string;
  port: number;
  /** Set for a `file:` address, which `fetch` of Bun and Deno opens. */
  file?: string | undefined;
}

// Stands for the site itself in a relative address. HTTPS, as nearly every site.
const OWN_SITE = 'https://own-site.invalid';

const withoutBrackets = (host: string) => host.replace(/^\[|\]$/g, '');

/**
 * Undefined for what is no address, and for a path on the site itself.
 * `//10.0.0.5/` looks like one, and a fetcher that takes relative addresses
 * (`event.fetch` of SvelteKit) goes to 10.0.0.5 for it.
 */
export function targetOf(input: string | URL | Request): Target | undefined {
  // Not `instanceof`: a `Request` of undici or of a polyfill is another class.
  const text = typeof input === 'object' && 'url' in input ? input.url : String(input);
  // Without the base first, as `fetch` does: with it, `https:10.0.0.5/` is a path.
  const absolute = URL.canParse(text);
  if (!absolute && !URL.canParse(text, OWN_SITE)) return undefined;
  const url = absolute ? new URL(text) : new URL(text, OWN_SITE);
  if (!absolute && url.origin === OWN_SITE) return undefined;
  if (url.protocol === 'file:') return { host: url.hostname, port: 0, file: url.href };
  const port = Number(url.port) || (url.protocol === 'https:' ? 443 : 80);
  // `URL` keeps the brackets of an IPv6 host; the classifier wants the address.
  return { host: withoutBrackets(url.hostname), port };
}

/** Whether `target` is the site the request was sent to. */
export function isSelf(request: NormalizedRequest, target: Target): boolean {
  const site = `http://${request.headers.get('host') ?? 'localhost'}`;
  // The client writes this header: one that is no host names no site, and
  // must not end the check.
  if (!URL.canParse(site)) return false;
  const own = new URL(site);
  const ports = own.port ? [Number(own.port)] : [80, 443];
  return withoutBrackets(own.hostname) === target.host && ports.includes(target.port);
}
