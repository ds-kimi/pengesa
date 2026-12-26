import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SecurityEvent } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { startDashboard } from '../../src/dashboard/start.ts';
import { renderMain } from '../../src/dashboard/view/page.ts';
import { endOf } from '../../src/events/read/cursor.ts';
import { readEvents } from '../../src/events/read/files.ts';
import { follow } from '../../src/events/read/follow.ts';
import { asEvent, parseEvents } from '../../src/events/read/parse.ts';
import { renderReport } from '../../src/report/report.ts';
import { line, sample, until } from '../support/events.ts';
import { cli, project } from '../support/project.ts';

const at = (hour: number, path: string) =>
  sample({
    time: new Date(Date.now() - hour * 3_600_000).toISOString(),
    request: { method: 'GET', path },
  });

it('events are found among the other lines of a log, however they are written', () => {
  const event = at(1, '/x');
  const spaced = JSON.stringify({ pengesa: event }).replaceAll('":', '": ');
  const lines = ['{"level":30,"msg":"a"}', `web | ${line(event).trim()}`, spaced, '{', 'text'];
  expect(parseEvents([...lines, JSON.stringify(event)].join('\n'))).toHaveLength(3);
});

describe('events of several files, and of a file that grows', () => {
  it('come oldest first, whichever file is named last', async () => {
    const files = {
      'a.jsonl': line(at(3, '/3')) + line(at(1, '/1')),
      'b.jsonl': line(at(2, '/2')),
    };
    const root = project(files);
    const read = readEvents([join(root, 'a.jsonl'), join(root, 'b.jsonl')]);
    expect(read.map(({ request }) => request.path)).toEqual(['/3', '/2', '/1']);
  });

  it('are shown once each when written during the first read', async () => {
    const root = project({ 'a.jsonl': line(at(2, '/before')) });
    const file = join(root, 'a.jsonl');
    const end = endOf(file);
    appendFileSync(file, line(at(1, '/during')));
    for (const whole of [undefined, 64])
      expect(readEvents([file], whole, new Map([[file, end.offset]]))).toHaveLength(1);
    const seen: SecurityEvent[] = [];
    const stop = follow(file, (events) => seen.push(...events), 20, end);
    await until(() => seen.length > 0);
    stop();
    expect(seen.map(({ request }) => request.path)).toEqual(['/during']);
  });

  it('reach a dashboard that was open before the file was there', async () => {
    const file = join(project({}), 'late.jsonl');
    const dashboard = await startDashboard({ files: [file], port: 0 });
    appendFileSync(file, line(at(1, '/late')));
    await until(() => dashboard.store.all().length === 1);
    await dashboard.close();
  });
});

describe('pengesa dashboard', () => {
  it('makes a secret of its own when the one given is empty', async () => {
    const before = new Set(process.listeners('SIGTERM'));
    const args = ['--port', '0', '--ingest', '--secret', ''];
    const running = cli(project({}), 'dashboard', ...args);
    const added = () => process.listeners('SIGTERM').filter((one) => !before.has(one));
    await until(() => added().length > 0);
    for (const stop of added()) stop('SIGTERM');
    expect((await running).stdout).toMatch(/PENGESA_DASHBOARD_SECRET=[\w-]{32}/);
  });

  // Every field of the wrong or the worst kind, with a fixed seed.
  it('renders no event of a hostile file as markup, and breaks on none', () => {
    const texts = [
      '<script>x</script>',
      '"><img src=x>',
      '\ud800',
      '\u202e',
      '',
      '//',
      '__proto__',
      '*',
    ];
    const odd = [1, null, true, { html: '<img src=x>' }, ['<img src=x>']];
    let seed = 7;
    const pick = <T>(list: readonly T[]) => {
      seed = (seed * 48271) % 2147483647;
      return list[seed % list.length] as T;
    };
    let shown = 0;
    for (let i = 0; i < 3000; i++) {
      const any = () => (pick([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) ? pick(texts) : pick(odd));
      const [a, b, c, d, e, f, g, h] = Array.from({ length: 8 }, any);
      const request = { method: a, path: b, ip: c, userAgent: d };
      const finding = { ruleId: e, reason: f, level: g, action: h, value: b, key: c, source: d };
      const event = asEvent({ ...sample(), request, findings: [{ ...finding, wouldBlock: a }] });
      if (!event) continue;
      shown++;
      const page = renderMain([{ id: 1, event }], { ip: String(c) }).html;
      expect(page).not.toMatch(/<script|<img|\[object/);
      expect(renderReport([event], 'p', 's')).toContain('| Flagged | 1 |');
    }
    expect(shown).toBeGreaterThan(500);
  });
});

describe('pengesa report', () => {
  it('writes no terminal code in the file of --out', async () => {
    const event = at(1, '/a');
    const root = project({
      'a.jsonl': line({
        ...event,
        findings: [{ ...event.findings[0]!, value: '\u001b]0;owned\u0007x' }],
      }),
    });
    await cli(root, 'report', 'a.jsonl', '--out', 'week.md');
    const text = readFileSync(join(root, 'week.md'), 'utf8');
    expect(text).toContain('owned');
    expect(text).not.toContain('\u001b');
  });

  it('refuses a period that ends before it starts, or that no date can hold', async () => {
    const root = project({});
    const turned = await cli(root, 'report', '--since', '2026-12-20', '--until', '2026-12-01');
    expect(turned).toMatchObject({ code: 1, stdout: '' });
    expect(turned.stderr).toContain('--since is not before --until');
    const far = await cli(root, 'report', '--since', '99999999999d');
    expect(far.stderr).toContain('"99999999999d" is not a time');
  });
});
