import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PengesaConfig } from '@pengesa/core';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Attempt } from './first-minutes/attempts.ts';
import { SECTIONS } from './first-minutes/more.ts';
import { play } from './first-minutes/play.ts';
import { harmed, line, type Row, refused, rulesOf } from './first-minutes/table.ts';

// What anybody tries first, against an app with a hole behind every route.
// `docs/first-attacks.md` shows the result: a change that turns a blocked line
// into a silent one changes the page, or fails here.

const attempts = SECTIONS.flatMap(([, list]) => list);
const page = readFileSync(join(import.meta.dirname, '../../../docs/first-attacks.md'), 'utf8');
const rules = Object.fromEntries(
  ['sqli', 'nosqli', 'shell', 'path', 'ssrf', 'code'].map((id) => [`${id}.sink`, 'block']),
) as NonNullable<PengesaConfig['rules']>;
const login = { id: 'login', path: '/login', methods: ['POST'], limit: 5, window: '1m' };
// A busy machine would skip the request rules, and the page would change with it.
const with_ = (config: PengesaConfig) => play({ timeBudgetMs: 10_000, ...config }, attempts);

// The app is written for the shell and the files of a Unix system.
describe.skipIf(process.platform === 'win32')('the first ten minutes', () => {
  const rows = new Map<Attempt, Row>();
  beforeAll(async () => {
    const [off, monitor, alone, named] = await Promise.all([
      with_({ mode: 'off' }),
      with_({ mode: 'monitor' }),
      with_({ mode: 'block' }),
      with_({ mode: 'block', rules, rateLimits: [login] }),
    ]);
    attempts.forEach((attempt, i) => {
      const row = { off: off[i], monitor: monitor[i], alone: alone[i], named: named[i] };
      rows.set(attempt, row as Row);
    });
  }, 60_000);

  it('tries attacks that work when they say so', () => {
    const idle = attempts.filter((a) => a.harm && !harmed(a, (rows.get(a) as Row).off));
    expect(idle.map(({ name }) => name)).toEqual([]);
    expect(attempts.length).toBeGreaterThanOrEqual(80);
  });

  it.each(SECTIONS)('%s: is what the page says', (title, list) => {
    const start = page.indexOf(`\n### ${title}\n`);
    const text =
      page
        .slice(start + 1)
        .split('\n### ')[0]
        ?.split('\n## ')[0] ?? '';
    const written = text.split('\n').filter((row) => row.startsWith('| '));
    expect(written.slice(1)).toEqual(list.map((a) => line(a, rows.get(a) as Row)));
  });

  it('is the same with mode block alone as in monitor: nothing is refused', () => {
    for (const { monitor, alone } of rows.values()) {
      expect(refused(alone)).toBe(false);
      expect(rulesOf(alone)).toEqual(rulesOf(monitor));
    }
  });
});
