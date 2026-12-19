import { beforeAll, describe, expect, it } from 'vitest';
import {
  type CorpusCase,
  formatReport,
  type ReplayReport,
  replay,
} from '../packages/core/src/index.ts';
import { defaultRules } from '../packages/rules/src/index.ts';
import { loadCorpus } from './support/corpus.ts';

// The replay suite: every recorded request goes through the request layer
// and, where the case names one, through the sink check, and the outcome is
// compared with what the case records. The numbers it prints are the ones
// quoted in the docs.

/** Cases each detector must have on each side. */
const MINIMUM = 30;
/** Bypass attempts each detector must have been put through. */
const BYPASS_MINIMUM = 15;

/**
 * An attack that pengesa lets pass where it could have stopped it: at the
 * sink when the case has one, else at the request layer, which is all a
 * rule without a sink has.
 */
function gotThrough(entry: CorpusCase): boolean {
  if (entry.label !== 'attack') return false;
  return entry.sink ? entry.expect.sink === 'allow' : entry.expect.request === 'allow';
}

describe('corpus replay', () => {
  const cases = loadCorpus();
  let report: ReplayReport;

  beforeAll(async () => {
    report = await replay(cases, { rules: defaultRules });
    console.log(formatReport(report));
  });

  it('has unique ids and enough cases per detector', () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    for (const [name, stats] of Object.entries(report.detectors)) {
      expect(stats.attacks, `${name} attacks`).toBeGreaterThanOrEqual(MINIMUM);
      expect(stats.benign, `${name} benign`).toBeGreaterThanOrEqual(MINIMUM);
    }
  });

  it('does what every case records', () => {
    const unexpected = report.unexpected.map((r) => ({
      id: r.case.id,
      request: `${r.request} (expected ${r.case.expect.request}) ${r.rules.join(',')}`,
      sink: `${r.sink} (expected ${r.case.expect.sink}) ${r.sinkReason ?? ''}`,
    }));
    expect(unexpected).toEqual([]);
  });

  // The one case recorded otherwise is an article that quotes a working
  // Log4Shell lookup: the text is the attack, whoever wrote it.
  it('reports no benign call at a sink', () => {
    const blocked = report.results.filter((r) => r.case.label === 'benign' && r.sink === 'block');
    expect(blocked.map((r) => r.case.id)).toEqual(['jndi-b-025']);
  });

  it('gives a known miss a note that says why', () => {
    for (const miss of cases.filter(gotThrough)) expect(miss.note, miss.id).toMatch(/Known miss/);
  });

  // Stress rounds: attacks written to get around a detector that already
  // exists (`corpus/bypass/`). Each one stays with what became of it.
  it('holds the bypass attempts of every detector', () => {
    const attempts = cases.filter((c) => c.id.includes('-x-'));
    const lines: string[] = [];
    for (const name of Object.keys(report.detectors)) {
      const own = attempts.filter((c) => c.detector === name);
      const through = own.filter(gotThrough).map((c) => c.id);
      expect(own.length, `${name} bypass attempts`).toBeGreaterThanOrEqual(BYPASS_MINIMUM);
      lines.push(
        `${name.padEnd(10)} ${own.length} attempts, ${through.length} through ${through.join(' ')}`,
      );
    }
    console.log(`bypass attempts\n${lines.join('\n')}`);
  });
});
