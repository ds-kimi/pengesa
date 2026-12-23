import { describe, expect, it } from 'vitest';
import { renderMain } from '../../src/dashboard/view/page.ts';
import type { AppStatus } from '../../src/dashboard/view/running/detectors.ts';
import { sample } from '../support/events.ts';

const one = [{ id: 1, event: sample() }];

describe('dashboard view states', () => {
  it('says how events arrive when there are none yet', () => {
    const out = renderMain([], {}).html;
    expect(out).toContain('No events yet.');
    expect(out).not.toContain('Clear filters');
  });

  it('offers to clear filters that match nothing', () => {
    const out = renderMain(one, { rule: 'probe.dotenv' }).html;
    expect(out).toContain('No events match these filters.');
    expect(out).toContain('aria-label="Remove filter rule: probe.dotenv"');
    expect(out).toContain('<a href="/">Clear filters</a>');
  });

  it('shows a ranked list entry for each rule seen', () => {
    const out = renderMain(one, {}).html;
    expect(out).toContain('<code>sqli.sink</code><span>1</span>');
    expect(out).not.toContain('No events');
  });
});

describe('detectors panel', () => {
  const found = { ...sample().findings[0]!, ruleId: 'app.invoice-owner' };
  const events = [{ id: 1, event: sample({ findings: [found] }) }];
  const app: AppStatus = {
    detectors: [
      { id: 'app.invoice-owner', on: 'sql', off: false },
      { id: 'app.price', on: 'request', off: false },
      { id: 'app.hosts', on: 'outbound', off: true },
    ],
    config: { rules: { 'app.price': 'block' } },
    mode: 'monitor',
    forcedByEnv: false,
  };

  it('says what each detector does now and how often it reported', () => {
    const rows = renderMain(events, {}, app).html.split('<tr>').slice(2);
    expect(rows[0]).toContain('switched off after 20 failures');
    expect(rows[1]).toMatch(/app\.invoice-owner.*reports.*>1<.*12-19 10:00:00/s);
    expect(rows[2]).toMatch(/app\.price.*blocks.*>0<.*never/s);
  });

  it('counts events a filter hides, and says when PENGESA_MODE keeps it from blocking', () => {
    const out = renderMain(events, { rule: 'other' }, { ...app, forcedByEnv: true }).html;
    expect(out).toMatch(/app\.invoice-owner<.*>1</s);
    expect(out).not.toContain('<td>blocks</td>');
  });

  it('counts an event once, keeps the last time, and says when the app has stopped', () => {
    const early = sample({ time: '2026-01-02T03:04:05.000Z', findings: [found, found] });
    const list = [...events, { id: 2, event: early }];
    const out = renderMain(list, {}, { ...app, alive: false }).html;
    expect(out).toMatch(/app\.invoice-owner<.*?>2<.*?12-19 10:00:00/s);
    expect(out).toContain('<th>Before it stopped</th>');
    expect(renderMain(list, {}, app).html).toContain('<th>Now</th>');
  });

  it('is left out for an app without detectors', () => {
    expect(renderMain(events, {}).html).not.toContain('Detectors of this app');
  });
});
