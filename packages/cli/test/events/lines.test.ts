import type { EventFinding, SecurityEvent } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { formatTriage } from '../../src/ai/print.ts';
import { applyFilter, parseFilter } from '../../src/dashboard/view/filter.ts';
import { renderMain } from '../../src/dashboard/view/page.ts';
import { asEvent } from '../../src/events/read/parse.ts';
import { linesToFix } from '../../src/events/summary/lines.ts';
import { renderReport } from '../../src/report/report.ts';
import { sample } from '../support/events.ts';

const finding = sample().findings[0] as EventFinding;
const at = (line: string | undefined, path = '/search?q=x', ruleId = 'sqli.sink'): SecurityEvent =>
  sample({
    request: { method: 'GET', path },
    findings: [{ ...finding, ruleId, ...(line ? { at: line, via: ['app/route.ts:9'] } : {}) }],
  });
const stored = (events: SecurityEvent[]) => events.map((event, id) => ({ id, event }));
const report = (events: SecurityEvent[]) => renderReport(events, 'a week', 'events.jsonl');

const EVENTS = [
  at('lib/search.ts:14'),
  at('lib/search.ts:14', '/search?q=y'),
  at('lib/search.ts:14', '/admin'),
  at('lib/run.ts:3', '/run', 'shell.sink'),
];
const HOSTILE = 'lib/<img src=x onerror=alert(1)>`|a.ts:1';

describe('events by the line that made the call', () => {
  it('counts each line, with its rules and its routes once', () => {
    const { lines, unknown } = linesToFix(EVENTS);
    expect(lines.map((line) => [line.at, line.count, [...line.rules], [...line.routes]])).toEqual([
      ['lib/search.ts:14', 3, ['sqli.sink'], ['GET /search', 'GET /admin']],
      ['lib/run.ts:3', 1, ['shell.sink'], ['GET /run']],
    ]);
    expect(unknown).toBe(0);
  });

  it('counts an event with two findings on a line once', () => {
    const twice = at('lib/a.ts:1');
    twice.findings.push({ ...(twice.findings[0] as EventFinding), ruleId: 'app.mine' });
    expect(linesToFix([twice]).lines).toMatchObject([{ count: 1 }]);
  });

  it('has nothing to fix at the line of a request that was too large to follow', () => {
    expect(linesToFix([at('lib/a.ts:1', '/x', 'input.untracked')]).lines).toEqual([]);
  });

  it('counts a refused program or host without a line as one not known', () => {
    const events = [
      at('lib/a.ts:1'),
      at(undefined, '/x', 'shell.deny'),
      at(undefined, '/x', 'xss.request'),
    ];
    expect(linesToFix(events).unknown).toBe(1);
  });

  it('skips an event whose lines are no texts', () => {
    const [first] = EVENTS[0]?.findings ?? [];
    expect(asEvent(EVENTS[0])).toBeDefined();
    for (const bad of [{ at: 1 }, { via: 'a.ts:1' }, { via: [{}] }])
      expect(asEvent(sample({ findings: [{ ...first, ...bad } as EventFinding] }))).toBeUndefined();
  });
});

describe('lines in the dashboard', () => {
  it('are listed, and lead to their events', () => {
    const page = renderMain(stored(EVENTS), {}).html;
    expect(page).toContain('<h2>2 lines to fix</h2>');
    expect(page).toContain('href="/?line=lib%2Fsearch.ts%3A14"');
    expect(page).toContain('called from app/route.ts:9');
    const filter = parseFilter(new URLSearchParams('line=lib/run.ts:3'));
    expect(applyFilter(stored(EVENTS), filter).map(({ id }) => id)).toEqual([3]);
  });

  it('lead to as many events as they count', () => {
    const events = stored([at('lib/a.ts:1'), at('lib/a.ts:1', '/x', 'input.untracked')]);
    const [line] = linesToFix(events.map(({ event }) => event)).lines;
    expect(applyFilter(events, { line: 'lib/a.ts:1' })).toHaveLength(line?.count ?? -1);
  });

  it('are shown as text', () => {
    const page = renderMain(stored([at(HOSTILE)]), { line: HOSTILE }).html;
    expect(page).toContain('lib/&lt;img src=x onerror=alert(1)&gt;');
    expect(page).not.toContain('<img');
  });

  it('are not mentioned for events of an older version, counted beside newer ones', () => {
    expect(renderMain(stored([at(undefined)]), {}).html).not.toMatch(/to fix|is not known/);
    const both = renderMain(stored([at(undefined), at('lib/a.ts:1')]), {}).html;
    expect(both).toContain('<h2>1 line to fix</h2>');
    expect(both).toContain('Events of calls whose line is not known: 1.');
  });
});

describe('lines in the report', () => {
  it('come first, with their count, rules and routes', () => {
    const text = report(EVENTS);
    expect(text).toContain('## 2 lines to fix');
    expect(text).toContain(
      '| `lib/search.ts:14` | 3 | `sqli.sink` | `GET /search`, `GET /admin` |',
    );
    expect(text.indexOf('lines to fix')).toBeLessThan(text.indexOf('## Top rules'));
  });

  it('cannot leave their cell', () => {
    const row = report([at(HOSTILE)])
      .split('\n')
      .find((line) => line.includes('<img'));
    expect(row).toContain('| `lib/<img src=x onerror=alert(1)>ʼ\\|a.ts:1` |');
  });

  it('leave a report of older events as it was', () => {
    expect(report([at(undefined)])).not.toMatch(/to fix|is not known/);
  });

  it('are cut where there are many', () => {
    const many = Array.from({ length: 30 }, (_, i) => at(`lib/a.ts:${i + 1}`));
    const routes = Array.from({ length: 9 }, (_, i) => at('lib/b.ts:1', `/${i}`));
    const text = report([...many, ...routes]);
    expect(text).toContain('## 31 lines to fix');
    expect(text).toContain('11 more lines with fewer events.');
    expect(text).toContain('`GET /4` and 4 more |');
  });
});

it('a verdict of pengesa ai names the line', () => {
  const text = formatTriage(EVENTS, [{ n: 4, verdict: 'attack', reason: 'x' }]);
  expect(text).toContain('GET /run shell.sink at lib/run.ts:3');
});
