import { existsSync } from 'node:fs';
import { join } from 'node:path';

// Hosts where the Next server is not a Node HTTP server pengesa can hook at
// dispatch. On Vercel this is read from `@vercel/next`, not tested (see
// docs/design.md, Next.js note 2).
const MARKERS: ReadonlyArray<[string, string]> = [
  ['wrangler.toml', 'Cloudflare (wrangler.toml)'],
  ['wrangler.json', 'Cloudflare (wrangler.json)'],
  ['wrangler.jsonc', 'Cloudflare (wrangler.jsonc)'],
  ['open-next.config.ts', 'OpenNext (open-next.config.ts)'],
  ['vercel.json', 'Vercel (vercel.json)'],
  ['.vercel', 'Vercel (.vercel/)'],
];

/**
 * Why the app needs the request layer in `proxy.ts` / `middleware.ts`, or
 * undefined when it runs on a Node server where `register()` covers it.
 * `--edge` and `--no-edge` override what the files suggest.
 */
export function edgeReason(root: string, flag: boolean | undefined): string | undefined {
  if (flag === true) return 'asked with --edge';
  if (flag === false) return undefined;
  return MARKERS.find(([file]) => existsSync(join(root, file)))?.[1];
}
