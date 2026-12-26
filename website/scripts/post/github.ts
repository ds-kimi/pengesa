import { isDay } from '../../lib/blog/post/dates.ts';
import { site } from '../../lib/site.ts';

const API = site.repository.replace('github.com', 'api.github.com/repos');
// Only a name that a post can have: it is printed, and a stranger writes it.
const POST = /^website\/content\/blog\/([a-z0-9][a-z0-9-]*)\/index\.mdx$/;

/** A day that somebody asked for in an open pull request. */
export interface Claim {
  day: string;
  slug: string;
  /** The number of the pull request. The one opened first keeps the day. */
  pull: number;
  by: string;
}

interface Pull {
  number: number;
  user: { login: string } | null;
}

interface ChangedFile {
  filename: string;
  status: string;
  patch?: string;
}

export type Get = (address: string) => Promise<Response>;

async function read<T>(get: Get, address: string): Promise<T> {
  const response = await get(address);
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return (await response.json()) as T;
}

/** The day is in the lines that the pull request adds: no other file has to be fetched. */
async function claimsOf({ number, user }: Pull, get: Get): Promise<Claim[]> {
  const files = await read<ChangedFile[]>(get, `${API}/pulls/${number}/files?per_page=100`);
  return files.flatMap(({ filename, status, patch = '' }) => {
    const slug = filename.match(POST)?.[1];
    const day = patch.match(/^\+date:\s*["']?(\d{4}-\d\d-\d\d)["']?\s*$/m)?.[1];
    // A stranger writes the day too: one that does not exist would stop the check of everybody.
    if (!slug || !day || !isDay(day) || status === 'removed') return [];
    return [{ day, slug, pull: number, by: user?.login ?? 'somebody' }];
  });
}

const timed: Get = (address) => fetch(address, { signal: AbortSignal.timeout(8_000) });

/**
 * The days taken by open pull requests, from the public API: no account and no token.
 * Nothing when it cannot be asked, and the caller says so.
 */
export async function openClaims(get: Get = timed): Promise<Claim[] | undefined> {
  try {
    const pulls = await read<Pull[]>(get, `${API}/pulls?state=open&sort=created&per_page=50`);
    return (await Promise.all(pulls.map((pull) => claimsOf(pull, get)))).flat();
  } catch {
    return undefined;
  }
}
