import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  dockerAvailable,
  type Postgres,
  startPostgres,
} from '../../../../tests/support/postgres.ts';
import { ATTEMPTS } from './attempts.ts';
import { BENIGN } from './benign.ts';
import { CONTEXTS, SCHEMA } from './contexts.ts';
import { SERVER_ARGS } from './oracle.ts';
import { loadExternalSets, type PayloadSet } from './payloads.ts';
import { type Report, runDifferential } from './run.ts';

// Differential test: the Postgres tokenizer against Postgres itself. Set
// PENGESA_DIFF_FULL=1 to run every external payload instead of a sample.

const hasDocker = dockerAvailable();
const perSet = process.env.PENGESA_DIFF_FULL ? Number.POSITIVE_INFINITY : 1_500;
const outFile = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  '..',
  'node_modules',
  '.cache',
  'pengesa',
);

if (!hasDocker) console.warn('SKIPPED: differential test against Postgres needs Docker');

function table(report: Report): string {
  const rows = Object.entries(report.byContext).map(
    ([id, c]) =>
      `${id.padEnd(28)} caught ${c.caught} passed ${c.passed} single-token ${c['single-token']} missed ${c.missed} over-blocked ${c['over-blocked']}`,
  );
  const pct = (report.agreement * 100).toFixed(3);
  return [`cases ${report.cases}, agreement ${pct}%`, ...rows].join('\n');
}

describe.skipIf(!hasDocker)('postgres tokenizer against the engine', () => {
  let db: Postgres;
  let report: Report;

  beforeAll(async () => {
    db = await startPostgres(SCHEMA, SERVER_ARGS);
    const external = await loadExternalSets(perSet);
    if (typeof external === 'string') console.warn(`SKIPPED: ${external}`);
    const sets: PayloadSet[] = [
      BENIGN,
      ATTEMPTS,
      ...(typeof external === 'string' ? [] : external),
    ];
    report = await runDifferential(db.url, sets);
    mkdirSync(outFile, { recursive: true });
    writeFileSync(join(outFile, 'differential-postgres.json'), JSON.stringify(report, null, 1));
    console.log(table(report));
  });

  afterAll(() => db?.stop());

  it('never misses a change of structure the engine sees', () => {
    expect(report.disagreements.filter((c) => c.outcome === 'missed')).toEqual([]);
  });

  it('never blocks a value the application escaped correctly', () => {
    const escaped = new Set(CONTEXTS.filter((c) => c.escaped).map((c) => c.id));
    const wrong = report.disagreements.filter(
      (c) => c.outcome === 'over-blocked' && escaped.has(c.context),
    );
    expect(wrong).toEqual([]);
  });

  it('never blocks a value the engine reads as one literal', () => {
    expect(report.disagreements.filter((c) => c.outcome === 'over-blocked')).toEqual([]);
  });
});
