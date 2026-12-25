import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ProtectionReport } from '@pengesa/node/internal';
import { describe, expect, it } from 'vitest';
import { cli, json, project } from './support/project.ts';

async function doctor(protection: ProtectionReport[] | undefined, mode = 'monitor') {
  const root = project({ 'package.json': json({ dependencies: { express: '5.0.0' } }) });
  const status = {
    ...{ schema: 1, pid: process.pid, root, version: '0.0.0', startedAt: '', updatedAt: '' },
    ...{ config: {}, mode, forcedByEnv: false, trustProxy: false, rateLimits: 0 },
    ...{ store: 'memory', hooks: [], callsWithoutContext: 0, protection },
    requests: { seen: 2, forwarded: 0 },
  };
  writeFileSync(join(root, 's.json'), JSON.stringify(status));
  return cli(root, 'doctor', '--status', 's.json');
}

const NONE = { held: [], problems: [], unverified: [] };

describe('doctor on row-level security', () => {
  it('names the role and the tables whose security is on', async () => {
    const held = Array.from({ length: 12 }, (_, i) => `t${i}`);
    const { code, stdout } = await doctor([{ ...NONE, role: 'app', held }]);
    expect(code).toBe(0);
    expect(stdout).toContain('role app: row-level security is on for 12 table(s) used: t0, t1');
    expect(stdout).toContain('t9 and 2 more.');
  });

  it('gives the SQL that repairs what is wrong, and warns only of what is sure', async () => {
    const repair = 'ALTER TABLE public.a ENABLE ROW LEVEL SECURITY;';
    const off = { reason: 'row-level security is off on a', sure: true, repair };
    const { code, stdout } = await doctor([{ ...NONE, problems: [off] }]);
    expect(code).toBe(1);
    expect(stdout).toContain(`off on a. ${repair}`);
    const unsure = { reason: 'no policy of b reads app.org', sure: false };
    expect((await doctor([{ ...NONE, problems: [unsure] }])).code).toBe(0);
  });

  it('says what was not verified, and nothing without the setting', async () => {
    const { stdout } = await doctor([{ ...NONE, unverified: ['no connection was free'] }]);
    expect(stdout).toContain('not verified: no connection was free.');
    expect((await doctor(undefined)).stdout).not.toContain('Row-level security');
    expect((await doctor([{ ...NONE, unverified: ['x'] }], 'off')).stdout).not.toContain('Row-l');
  });
});
