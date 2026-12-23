import type { StatusSnapshot } from '@pengesa/node/internal';
import { describe, expect, it } from 'vitest';
import { unseenPathLines } from '../src/doctor/setup/paths.ts';

/** What doctor says of a limit on `path`, after requests on `seen`. */
function said(path: string, ...seen: string[]): string {
  const routes = seen.map((one) => ({ method: 'GET', path: one, statuses: { '2xx': 1 } }));
  const config = { rateLimits: [{ id: 'a', path, limit: 1, window: '1m' }] };
  const snapshot = { config, routes, mode: 'monitor' } as unknown as StatusSnapshot;
  return unseenPathLines(snapshot)
    .map(({ text }) => text)
    .join();
}

describe('doctor on the path of a procedure', () => {
  it('knows one that was only called in a batch', () => {
    expect(said('/api/trpc/auth.login', '/api/trpc/user.me,auth.login')).toBe('');
    expect(said('/api/trpc/auth.login', '/api/trpc/user.me,post.list')).toContain(
      'no request came',
    );
  });

  it('says nothing after a batch too long to be kept by name', () => {
    expect(said('/api/trpc/auth.login', '/api/trpc/:id')).toBe('');
    expect(said('/other/auth.login', '/api/trpc/:id')).toContain('no request came');
  });
});
