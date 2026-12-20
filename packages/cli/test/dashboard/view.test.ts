import { describe, expect, it } from 'vitest';
import { renderMain } from '../../src/dashboard/view/page.ts';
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
