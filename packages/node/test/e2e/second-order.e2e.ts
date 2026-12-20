import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SecurityEvent } from '@pengesa/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ATTEMPTS } from '../../../core/test/differential/attempts.ts';
import { BENIGN } from '../../../core/test/differential/benign.ts';
import { type Case, compare } from '../../../core/test/differential/compare.ts';
import type { QueryContext } from '../../../core/test/differential/contexts.ts';
import { DIALECT_ATTEMPTS } from '../../../core/test/differential/dialect-attempts.ts';
import { baselineFingerprints, type Oracle } from '../../../core/test/differential/oracle.ts';
import { loadExternalSets, type PayloadSet } from '../../../core/test/differential/payloads.ts';
import { sqliteSubject } from '../../../core/test/differential/sqlite-oracle.ts';
import { loadTamperSet } from '../../../core/test/differential/tamper.ts';
import { guard, guardJob, install, untrusted } from '../../src/index.ts';

// Second-order injection held to the evidence of D18. Every value of the
// payload sets the differential test uses (libinjection, PayloadsAllTheThings,
// sqlmap's tamper scripts, our own attempts and benign text) is stored in a
// real SQLite database with a bound insert, read back inside guardJob() and
// marked untrusted(), then written into each SQLite query context and sent
// through the hooked driver. SQLite's own compiled program says whether the
// structure changed. The verdict in the job must be the verdict the same
// value gets when it arrives in a request, case for case, so the misses
// stay at the zero the differential test holds.
//
// Set PENGESA_DIFF_FULL=1 to run every external payload instead of a sample.

const sqlite = await import('node:sqlite').catch(() => undefined);
const perSet = process.env.PENGESA_DIFF_FULL ? Number.POSITIVE_INFINITY : 1_500;
const events: SecurityEvent[] = [];

interface Result {
  request: Case;
  /** True when the hooked driver refused the query in the job. */
  blockedInJob: boolean;
}

async function payloadSets(): Promise<PayloadSet[]> {
  const sets: PayloadSet[] = [BENIGN, ATTEMPTS, DIALECT_ATTEMPTS];
  const external = await loadExternalSets(perSet);
  if (typeof external === 'string') console.warn(`SKIPPED: ${external}`);
  else sets.push(...external);
  const tamper = loadTamperSet();
  if (typeof tamper === 'string') console.warn(`SKIPPED: ${tamper}`);
  else sets.push(tamper);
  return sets;
}

describe.skipIf(!sqlite)('stored values, read back in a job, judged by SQLite', () => {
  const results: Result[] = [];
  let changedInStorage = 0;
  let oracle: Oracle;
  let escaped = new Set<string>();

  beforeAll(async () => {
    install(
      { mode: 'block', rules: { 'sqli.sink': 'block' } },
      { log: false, sinks: [{ name: 'test', write: (e) => void events.push(e) }] },
    );
    const { DatabaseSync } = sqlite as typeof import('node:sqlite');
    const store = guard(new DatabaseSync(':memory:'));
    store.exec('CREATE TABLE stored (v TEXT)');
    const subject = sqliteSubject(sqlite as typeof import('node:sqlite'));
    oracle = await subject.open(0, false);
    escaped = new Set(subject.contexts.filter((c) => c.escaped).map((c) => c.id));
    const baselines = new Map<string, string[]>();
    for (const c of subject.contexts) baselines.set(c.id, await baselineFingerprints(oracle, c));
    const options = { dialect: 'sqlite' as const, backslashEscapes: false, ansiQuotes: false };

    const insert = store.prepare('INSERT INTO stored VALUES (?)');
    const read = store.prepare('SELECT v FROM stored WHERE rowid = ?');
    for (const set of await payloadSets()) {
      for (const value of set.values) {
        if (!value || value.includes('\0')) continue;
        const id = insert.run(value).lastInsertRowid;
        for (const context of subject.contexts) {
          const job = guardJob('digest', () => {
            const [row] = untrusted(read.all(id)) as unknown as { v: string }[];
            const v = (row as { v: string }).v;
            return { v, blocked: refused(store, context, v) };
          });
          const { v, blocked } = job();
          if (v !== value) changedInStorage++;
          const known = baselines.get(context.id) as string[];
          const request = await compare(oracle, known, context, set.name, v, options);
          results.push({ request, blockedInJob: blocked });
        }
      }
    }
    const count = (outcome: string) => results.filter((r) => r.request.outcome === outcome).length;
    const summary = {
      cases: results.length,
      values: results.length / subject.contexts.length,
      contexts: subject.contexts.length,
      blockedInJob: results.filter((r) => r.blockedInJob).length,
      outcomes: Object.fromEntries(
        ['caught', 'passed', 'single-token', 'missed', 'over-blocked'].map((o) => [o, count(o)]),
      ),
      changedInStorage,
      escapedCases: results.filter((r) => escaped.has(r.request.context)).length,
    };
    const outDir = join(
      import.meta.dirname,
      '..',
      '..',
      '..',
      '..',
      'node_modules',
      '.cache',
      'pengesa',
    );
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, 'second-order-sqlite.json'), JSON.stringify(summary, null, 1));
    console.log('second-order:', JSON.stringify(summary));
  }, 900_000);

  afterAll(() => oracle?.close());

  it('gives a value read back in a job the verdict it gets in a request', () => {
    const differ = results.filter((r) => r.blockedInJob !== (r.request.reason !== undefined));
    expect(differ.map((r) => [r.request.context, r.request.value])).toEqual([]);
  });

  it('never misses a change of structure SQLite sees', () => {
    const missed = results.filter((r) => r.request.outcome === 'missed');
    expect(missed.map((r) => [r.request.context, r.request.value])).toEqual([]);
  });

  it('never blocks a value the application escaped correctly', () => {
    const wrong = results.filter((r) => r.blockedInJob && escaped.has(r.request.context));
    expect(wrong.map((r) => [r.request.context, r.request.value])).toEqual([]);
  });

  it('ran enough cases to mean something', () => {
    expect(results.length).toBeGreaterThan(10_000);
  });
});

/**
 * Builds the query of `context` from the value read back and prepares it on
 * the hooked driver. True when pengesa refused it; a query that compiles or
 * fails in SQLite itself was let through.
 */
function refused(
  db: import('node:sqlite').DatabaseSync,
  context: QueryContext,
  value: string,
): boolean {
  const written = context.escape ? context.escape(value) : value;
  try {
    db.prepare(context.template(written));
  } catch (error) {
    return (error as { code?: string }).code === 'PENGESA_BLOCKED';
  }
  return false;
}
