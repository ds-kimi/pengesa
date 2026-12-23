import { afterEach, expect, it, vi } from 'vitest';
import { pengesa } from '../src/index.ts';

const error = vi.spyOn(console, 'error').mockImplementation(() => {});
afterEach(() => error.mockClear());

it('is quiet in monitor, and in block once a rule is named', () => {
  pengesa({ mode: 'monitor' });
  pengesa({ mode: 'block', rules: { 'probe.dotenv': 'block' } });
  expect(error).not.toHaveBeenCalled();
});

it('says once that mode block alone blocks no request rule', () => {
  pengesa({ mode: 'block' });
  pengesa({ mode: 'block' });
  expect(error.mock.calls.map(([text]) => text)).toEqual([
    expect.stringContaining('[pengesa] mode block, but no request rule blocks'),
  ]);
});

it('names the settings that only a Node server applies', () => {
  const rules = { 'sqli.sink': 'block', 'ssrf.sink': 'block', 'probe.vcs': 'block' } as const;
  pengesa({ rules, tenant: { column: 'org' }, commands: { allow: [] }, deny: { users: ['7'] } });
  expect(error.mock.calls.map(([text]) => text)).toEqual([
    expect.stringContaining(
      '[pengesa] sqli.sink, tenant, commands.allow, deny.users: not applied here',
    ),
  ]);
});

it('says once that the address of a client is not known, when a setting needs it', async () => {
  const request = new Request('http://app.test/');
  const deny = { ips: ['192.0.2.1'] };
  const limited = pengesa({ deny, rateLimits: [{ id: 'a', limit: 9, window: '1m' }] });
  await limited.inspect(request, '192.0.2.9');
  await pengesa({}).inspect(request);
  expect(error).not.toHaveBeenCalled();
  await limited.inspect(request);
  await limited.inspect(request);
  expect(error.mock.calls).toEqual([[expect.stringContaining('rateLimits, deny.ips let')]]);
});
