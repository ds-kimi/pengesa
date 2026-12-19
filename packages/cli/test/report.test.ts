import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseEvents } from '../src/events/read/parse.ts';
import { parseTime } from '../src/events/summary/period.ts';
import { renderReport } from '../src/report/report.ts';
import { line, sample } from './support/events.ts';
import { cli, project } from './support/project.ts';

const now = new Date('2026-12-19T12:00:00Z');

describe('event parsing', () => {
  it('reads JSON Lines, stdout logs with other lines, and webhook bodies', () => {
    const log = `> next start\n[pengesa] mode monitor\n${line(sample())}ready\n`;
    expect(parseEvents(log)).toHaveLength(1);
    expect(parseEvents(JSON.stringify({ schema: 1, events: [sample(), sample()] }))).toHaveLength(
      2,
    );
    expect(parseEvents(JSON.stringify(sample()))).toHaveLength(1);
    expect(parseEvents(JSON.stringify([{ schema: 2 }, { pengesa: { schema: 1 } }]))).toEqual([]);
  });

  it('parses relative times and dates, and says what it accepts', () => {
    expect(parseTime('24h', now).toISOString()).toBe('2026-12-18T12:00:00.000Z');
    expect(parseTime('2w', now).toISOString()).toBe('2026-12-05T12:00:00.000Z');
    expect(parseTime('2026-12-01').toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(() => parseTime('yesterday')).toThrow(/30m, 24h, 7d, 2w/);
  });
});

describe('pengesa report', () => {
  it('summarises outcomes, rules, addresses and paths', () => {
    const events = [
      sample(),
      sample({
        type: 'block',
        mode: 'block',
        request: { method: 'POST', path: '/login', ip: '198.51.100.9' },
      }),
      sample({
        findings: [{ ...sample().findings[0]!, ruleId: 'probe.dotenv', wouldBlock: false }],
      }),
    ];
    const text = renderReport(events, 'the week', 'events.jsonl');
    expect(text).toContain('| Blocked | 1 |');
    expect(text).toContain('| Flagged that block mode would have stopped | 1 |');
    expect(text).toContain('| `sqli.sink` | 2 |');
    expect(text).toContain('| `203.0.113.7` | 2 |');
    expect(text).toContain('| `/search` | 2 |');
    expect(text).toMatch(/## Latest blocks[\s\S]*block \| POST `\/login`/);
    expect(text).toContain('{ path: "/search", rules: ["probe.dotenv"] },');
  });

  it('keeps payloads from breaking out of code spans and tables', () => {
    const hostile = sample({
      request: { method: 'GET', path: '/a|b' },
      findings: [{ ...sample().findings[0]!, value: '`</td><script>x</script>|\n# title' }],
    });
    const text = renderReport([hostile], 'p', 'f');
    const row = text.split('\n').find((l) => l.includes('script')) ?? '';
    expect(row).toContain('`ʼ</td><script>x</script>\\| # title`');
    expect(text).not.toMatch(/^# title/m);
    expect(text).toContain('`/a\\|b`');
  });

  it('reads the default file and its rotations, filters the period and writes --out', async () => {
    const old = sample({ time: '2026-01-01T00:00:00.000Z' });
    const recent = sample({ time: new Date(Date.now() - 3_600_000).toISOString() });
    const root = project({
      '.pengesa/events.jsonl.1': line(old) + line(recent),
      '.pengesa/events.jsonl': line(recent),
    });
    const { code, stdout } = await cli(root, 'report', '--since', '1d', '--out', 'week.md');
    expect(code).toBe(0);
    expect(stdout).toBe('Report of 2 events written to week.md\n');
    expect(readFileSync(join(root, 'week.md'), 'utf8')).toContain('| Flagged | 2 |');
    const empty = await cli(root, 'report', '--since', '2026-01-02', '--until', '2026-01-03');
    expect(empty.stdout).toContain('No events in this period.');
  });
});
