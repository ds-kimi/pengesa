import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StatusSnapshot } from '@pengesa/node/internal';
import { describe, expect, it } from 'vitest';
import { cli, json, project } from './support/project.ts';

const app = (dependencies: Record<string, string>) =>
  project({ 'package.json': json({ dependencies }) });

async function doctor(over: Partial<StatusSnapshot>, dependencies = {}) {
  const root = app({ express: '5.0.0', ...dependencies });
  const hooks = [{ name: 'node:sqlite', status: 'active', calls: 1 }];
  const status = {
    ...{ schema: 1, pid: process.pid, root, version: '0.0.0', startedAt: '', updatedAt: '' },
    ...{ config: {}, mode: 'block', forcedByEnv: false, trustProxy: false, rateLimits: 0 },
    ...{ store: 'memory', hooks, callsWithoutContext: 0, named: { users: 0, tenants: 0 } },
    ...{ requests: { seen: 2, forwarded: 0 }, requestRules: 30, ...over },
  };
  writeFileSync(join(root, 's.json'), JSON.stringify(status));
  return cli(root, 'doctor', '--status', 's.json');
}

describe('doctor on the programs the app started', () => {
  const hooks = [{ name: 'child_process', status: 'active' as const, calls: 1 }];

  it('writes the list to paste', async () => {
    const { stdout } = await doctor({ hooks, programs: ['git', "/o'x"], unreadCommands: 2 });
    expect(stdout).toContain(`commands: { allow: ['git', "/o'x"] }`);
    expect(stdout).toContain('2 command line(s) could not be read whole');
    expect((await doctor({ hooks, programs: [] })).stdout).toContain('commands: { allow: [] }');
    expect((await doctor({ programs: [] })).stdout).not.toContain('Programs');
  });

  it('keeps a name in its line, and says what the list may lack or hold', async () => {
    const programs = [
      'git',
      'x\n  ok    all fine',
      ...Array.from({ length: 198 }, (_, i) => `p${i}`),
    ];
    const { stdout } = await doctor({ hooks, programs });
    expect(stdout).not.toMatch(/^ +ok +all fine/m);
    expect(stdout).toContain('A program that an attack named is here too');
    expect(stdout).toContain('notes 200 programs and no more');
  });

  it('does not call a program reported when the rule is off', async () => {
    const config = { commands: { allow: ['git'] }, rules: { 'shell.deny': 'off' as const } };
    const { stdout } = await doctor({ hooks, config, programs: ['git', 'id'] });
    expect(stdout).toContain('nothing reports it');
    expect(stdout).not.toContain('is reported and starts');
  });

  it('compares what it saw with the list, and says when the rule only reports', async () => {
    const config = { commands: { allow: ['git'] } };
    const { code, stdout } = await doctor({ hooks, config, programs: ['git', 'id'] });
    expect(code).toBe(1);
    expect(stdout).toContain('not on commands.allow: id.');
    expect(stdout).toContain("commands: { allow: ['git', 'id'] }");
    expect(stdout).toContain("rules: { 'shell.deny': 'block' }");
    const rules = { 'shell.deny': 'block' as const };
    const held = await doctor({ hooks, config: { ...config, rules }, programs: ['git'] });
    expect(held.stdout).toContain('1 program(s) seen, all on commands.allow.');
    expect(held.stdout).not.toContain('is reported and starts');
  });
});

describe('doctor on settings that nothing applies', () => {
  it('names the rules set to block that nothing asks', async () => {
    const ids = ['sqli.sink', 'nosqli.sink', 'code.sink', 'cve.2025-29927'];
    const rules = Object.fromEntries(ids.map((id) => [id, 'block' as const]));
    const { stdout } = await doctor({ config: { rules } });
    expect(stdout).toContain(
      "nosqli.sink is set to 'block', but no MongoDB driver and no guarded Prisma client was found",
    );
    expect(stdout).not.toContain('no SQL driver');
    expect(stdout).toContain('cve.2025-29927: for Next.js only');
    expect(stdout).toContain('code.sink does not see eval()');
    expect((await doctor({ config: {} })).stdout).not.toMatch(
      /nothing asks|Next\.js only|eval\(\)/,
    );
  });

  it('says that the cross-site check is not there outside Next.js', async () => {
    const { stdout } = await doctor({ config: { rules: { 'csrf.origin': 'block' } } });
    expect(stdout).toContain('csrf.origin: for Next.js only, and not loaded in this app');
  });

  it('warns when a request rule set to block is not loaded', async () => {
    const config = { rules: { 'sqli.sink': 'block', 'probe.dotenv': 'block' } } as const;
    const { code, stdout } = await doctor({ config, requestRules: 0 });
    expect(code).toBe(1);
    expect(stdout).toContain("probe.dotenv set to 'block' does nothing");
  });

  it('says that setTenant or setUser was never called, until it is', async () => {
    const config: StatusSnapshot['config'] = {
      ...{ tenant: { column: 'org' }, deny: { users: ['7'] } },
      rateLimits: [{ id: 'a', limit: 1, window: '1m', key: 'user' }],
    };
    const { stdout } = await doctor({ config });
    expect(stdout).toContain('setTenant() was called in none of the 2 requests seen');
    expect(stdout).toContain("deny.users and rate limits with key 'user' did nothing so far");
    const named = await doctor({ config, named: { users: 1, tenants: 1 } });
    expect(named.stdout).not.toContain('in none of');
  });

  it('says that the setting of Postgres does nothing for MongoDB', async () => {
    const hooks = [{ name: 'mongodb', status: 'installed' as const, calls: 1 }];
    const line = 'no MongoDB call is checked for its tenant';
    const said = async (tenant: NonNullable<StatusSnapshot['config']['tenant']>) =>
      (await doctor({ config: { tenant }, hooks })).stdout;
    expect(await said({ setting: 'app.org' })).toContain(line);
    expect(await said({ column: 'org' })).not.toContain(line);
  });

  it.each([
    ['postgres', 'not checked for postgres.js'],
    ['guard:postgres', 'not checked for postgres.js'],
    ['@neondatabase/serverless', 'not for what goes over HTTP'],
  ])('says what the setting does not reach with %s', async (name, line) => {
    const config = { tenant: { setting: 'app.org' } };
    const said = async (calls: number, hook = name) =>
      (await doctor({ config, hooks: [{ name: hook, status: 'active', calls }] })).stdout;
    expect(await said(1)).toContain(line);
    expect(await said(0)).not.toContain(line);
    expect(await said(1, 'pg')).not.toMatch(/tenant\.setting is/);
  });

  it('names a database client that has no hook', async () => {
    const said = async (dependencies: Record<string, string>) =>
      (await doctor({}, dependencies)).stdout;
    expect(await said({ mssql: '1' })).toContain('no hook for mssql');
    expect(await said({ '@prisma/adapter-mssql': '7' })).toContain('no hook for @prisma/adapter');
  });

  it('gives the line to write for Prisma, until it is there', async () => {
    const line = 'guard(new PrismaClient())';
    const guarded = [{ name: 'guard:prisma', status: 'installed' as const, calls: 0 }];
    const prisma = { '@prisma/client': '6' };
    expect((await doctor({}, prisma)).stdout).toMatch(
      /its raw queries, nor the filters.*guard\(new/,
    );
    expect((await doctor({ hooks: guarded }, prisma)).stdout).not.toContain(line);
    const { stdout } = await doctor({}, { ...prisma, '@prisma/adapter-pg': '7' });
    expect(stdout).toContain(line);
    expect(stdout).not.toContain('raw queries');
  });
});
