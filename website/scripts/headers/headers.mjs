// Writes `headers.json`, beside `out/` and never in it: what a host has to send with each page.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { policyOf } from './policy.mjs';

const site = join(import.meta.dirname, '../..');

/** The same for every answer. HTTPS is the affair of the host, so nothing here speaks of it. */
const always = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
};

/**
 * `policies` has one content security policy for each page, by file name in `out/`, with `/` on
 * Windows too: under another name, a page would be sent without its policy.
 */
export function headersOf(out) {
  const pages = readdirSync(out, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.html'))
    .toSorted();
  const policies = pages.map((file) => [
    file.replaceAll(sep, '/'),
    policyOf(readFileSync(join(out, file), 'utf8')),
  ]);
  return { always, policies: Object.fromEntries(policies) };
}

if (import.meta.main) {
  const text = JSON.stringify(headersOf(join(site, 'out')), null, 2);
  writeFileSync(join(site, 'headers.json'), `${text}\n`);
}
