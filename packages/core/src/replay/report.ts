import type { CaseResult } from './types.ts';

/** Counts for one detector. A rate is undefined when it has no cases. */
export interface DetectorStats {
  attacks: number;
  benign: number;
  /** Attacks the request layer flagged. */
  requestDetected: number;
  /** Benign requests the request layer flagged. */
  requestFalsePositives: number;
  /** Attacks and benign requests that come with a sink call. */
  sinkAttacks: number;
  sinkBenign: number;
  sinkDetected: number;
  sinkFalsePositives: number;
}

export interface ReplayReport {
  results: CaseResult[];
  detectors: Record<string, DetectorStats>;
  /** Cases where a layer did something else than the case expects. */
  unexpected: CaseResult[];
}

const empty = (): DetectorStats => ({
  attacks: 0,
  benign: 0,
  requestDetected: 0,
  requestFalsePositives: 0,
  sinkAttacks: 0,
  sinkBenign: 0,
  sinkDetected: 0,
  sinkFalsePositives: 0,
});

function count(stats: DetectorStats, result: CaseResult): void {
  const attack = result.case.label === 'attack';
  if (attack) stats.attacks++;
  else stats.benign++;
  if (result.request === 'flag') stats[attack ? 'requestDetected' : 'requestFalsePositives']++;
  if (result.sink === undefined) return;
  stats[attack ? 'sinkAttacks' : 'sinkBenign']++;
  if (result.sink === 'block') stats[attack ? 'sinkDetected' : 'sinkFalsePositives']++;
}

/** Folds case results into per-detector counts. */
export function summarise(results: CaseResult[]): ReplayReport {
  const detectors: Record<string, DetectorStats> = {};
  for (const result of results) {
    const stats = detectors[result.case.detector] ?? empty();
    detectors[result.case.detector] = stats;
    count(stats, result);
  }
  return { results, detectors, unexpected: results.filter((r) => !r.asExpected) };
}

const rate = (hit: number, of: number) => (of ? `${((hit / of) * 100).toFixed(1)}%` : 'n/a');

/** One line per detector: detection and false-positive rates of both layers. */
export function formatReport(report: ReplayReport): string {
  const lines = Object.entries(report.detectors).map(([name, s]) =>
    [
      name.padEnd(10),
      `request ${rate(s.requestDetected, s.attacks)} detected`,
      `${rate(s.requestFalsePositives, s.benign)} false positives`,
      `| sink ${rate(s.sinkDetected, s.sinkAttacks)} detected`,
      `${rate(s.sinkFalsePositives, s.sinkBenign)} false positives`,
      `(${s.attacks} attacks, ${s.benign} benign)`,
    ].join(' '),
  );
  return lines.join('\n');
}
