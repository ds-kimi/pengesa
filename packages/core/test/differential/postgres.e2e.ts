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
import { MARKER, SERVER_ARGS } from './oracle.ts';
import { loadExternalSets, type PayloadSet } from './payloads.ts';
import { type Report, runDifferential } from './run.ts';
import { loadTamperSet } from './tamper.ts';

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
    const tamper = loadTamperSet();
    if (typeof tamper === 'string') console.warn(`SKIPPED: ${tamper}`);
    const sets: PayloadSet[] = [BENIGN, ATTEMPTS];
    if (typeof external !== 'string') sets.push(...external);
    if (typeof tamper !== 'string') sets.push(tamper);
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

  // Two kinds of block are right although the engine's fingerprint did not
  // move, and are counted and set aside. A value that is also a piece of the
  // query the developer wrote (`--` in a query with a comment) is found there
  // too, and that place does span tokens; docs/limits.md lists it under false
  // positives. A value with a line break in a `--` comment ends that comment;
  // when it goes on with `--` the rest is a comment again and the tree is the
  // same, but the value did leave the place it was written in.
  it('never blocks a value the engine reads as one literal', () => {
    const written = new Map(CONTEXTS.map((c) => [c.id, c.template(MARKER)]));
    const explained = (c: Report['disagreements'][number]) =>
      written.get(c.context)?.includes(c.value.trim()) ||
      (c.context === 'line-comment' && /[\r\n]/.test(c.value));
    const overBlocked = report.disagreements.filter((c) => c.outcome === 'over-blocked');
    console.log(`over-blocked, explained or not: ${overBlocked.length}`);
    expect(overBlocked.filter((c) => !explained(c))).toEqual([]);
  });
});
