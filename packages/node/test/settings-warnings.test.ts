import { expect, it } from 'vitest';
import { install } from '../src/index.ts';

it('warns of an option nothing reads and of a rule whose hook is off', () => {
  const lines: string[] = [];
  const options = {
    log: (line: string) => lines.push(line),
    hooks: { fs: false, childProcess: false, http: false },
    detector: [],
    clientIp: () => undefined,
  };
  const rules = { 'path.sink': 'block', 'sqli.sink': 'block', 'app.owner': 'block' } as const;
  const { config } = install({ mode: 'block', rules, commands: { allow: [] } }, options);
  expect(config.warnings).toEqual([
    expect.stringContaining('rules["app.owner"] is set to \'block\', but no detector'),
    expect.stringContaining('unknown option "detector" in the second argument'),
    expect.stringContaining('unknown hook "hooks.http"'),
    expect.stringContaining('rules["path.sink"] is set to \'block\', but hooks.fs is false'),
    expect.stringContaining('commands.allow is set, but hooks.childProcess is false'),
  ]);
  for (const text of config.warnings) expect(lines.join('\n')).toContain(`[pengesa] ${text}`);
});
