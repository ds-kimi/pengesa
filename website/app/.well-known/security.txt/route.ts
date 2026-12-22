import { site } from '../../../lib/site.ts';

export const dynamic = 'force-static';

const YEAR = 365 * 24 * 60 * 60 * 1000;

/** RFC 9116. It has to end within a year, and every build starts that year again. */
export function GET() {
  const built = new Date(process.env.SITE_BUILD_TIME ?? Date.now()).getTime();
  const lines = [
    `Contact: ${site.repository}/security/advisories/new`,
    `Expires: ${new Date(built + YEAR).toISOString()}`,
    `Policy: ${site.repository}/security/policy`,
    `Canonical: ${site.url}/.well-known/security.txt`,
    'Preferred-Languages: en',
  ];
  return new Response(`${lines.join('\n')}\n`, {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}
