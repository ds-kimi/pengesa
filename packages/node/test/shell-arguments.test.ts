import childProcess from 'node:child_process';
import { once } from 'node:events';
import { describe, expect, it } from 'vitest';
import { guardJob, install, untrusted } from '../src/index.ts';

const errors: unknown[] = [];
install(
  { mode: 'block', rules: { 'shell.sink': 'block' } },
  { log: false, sinks: [], onError: (error) => errors.push(error) },
);

/** An object of a client, as parsers of a query make them: `String()` throws. */
const nested = Object.assign(Object.create(null), { a: 'b' });

const start = guardJob('start', (option: string) =>
  childProcess.spawn('echo', ['a', nested, untrusted(option)]),
);

it('refuses a second command in the line of PowerShell, before it starts', () => {
  const service = guardJob('service', (name: string) =>
    childProcess.spawn('powershell.exe', ['-NoProfile', `Get-Service ${untrusted(name)}`]),
  );
  expect(() => service('a; calc')).toThrow(/shell/);
});

describe.skipIf(process.platform === 'win32')('an argument that has no text', () => {
  it('starts the program all the same, as Node does', async () => {
    const [code] = await once(start('b'), 'close');
    expect(code).toBe(0);
    expect(errors).toEqual([]);
  });

  it('does not hide the arguments beside it', () => {
    const attack = () => start('--upload-pack=x');
    expect(attack).toThrow(/argument injection/);
  });
});
