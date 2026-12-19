import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ATTEMPTS } from './attempts.ts';
import { BENIGN } from './benign.ts';
import type { Case } from './compare.ts';
import { DIALECT_ATTEMPTS } from './dialect-attempts.ts';
import { MARKER } from './oracle.ts';
import { loadExternalSets, type PayloadSet } from './payloads.ts';
import { type Report, runDifferential, type Subject } from './run.ts';
import { loadTamperSet } from './tamper.ts';

// The differential test of one dialect: its tokenizer against the engine
// itself. Set PENGESA_DIFF_FULL=1 to run every external payload instead of
// a sample.

const perSet = process.env.PENGESA_DIFF_FULL ? Number.POSITIVE_INFINITY : 1_500;
const root = join(import.meta.dirname, '..', '..', '..', '..');
const outDir = join(root, 'node_modules', '.cache', 'pengesa');

export interface Suite {
  /** Why the suite cannot run here, or undefined when it can. */
  unavailable: string | undefined;
  /** Starts the engine; `stop` is called when the suite ends. */
  start(): Promise<{ subject: Subject; stop(): void }>;
  /**
   * True for a block that is right although the engine's fingerprint did
   * not move, beyond the two kinds every dialect shares.
   */
  explained?(c: Case): boolean;
}

function table(report: Report): string {
  const rows = Object.entries(report.byContext).map(
    ([id, c]) =>
      `${id.padEnd(28)} caught ${c.caught} passed ${c.passed} single-token ${c['single-token']} missed ${c.missed} over-blocked ${c['over-blocked']}`,
  );
  const pct = (report.agreement * 100).toFixed(3);
  return [`cases ${report.cases}, agreement ${pct}%`, ...rows].join('\n');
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

/** Registers the differential test of `name`. */
export function describeDifferential(name: string, suite: Suite): void {
  if (suite.unavailable)
    console.warn(`SKIPPED: differential test against ${name}: ${suite.unavailable}`);

  describe.skipIf(suite.unavailable)(`${name} tokenizer against the engine`, () => {
    let stop: (() => void) | undefined;
    let subject: Subject;
    let report: Report;

    beforeAll(async () => {
      ({ subject, stop } = await suite.start());
      report = await runDifferential(subject, await payloadSets());
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, `differential-${name}.json`), JSON.stringify(report, null, 1));
      console.log(table(report));
    });

    afterAll(() => stop?.());

    it('never misses a change of structure the engine sees', () => {
      expect(report.disagreements.filter((c) => c.outcome === 'missed')).toEqual([]);
    });

    it('never blocks a value the application escaped correctly', () => {
      const escaped = new Set(subject.contexts.filter((c) => c.escaped).map((c) => c.id));
      const wrong = report.disagreements.filter(
        (c) => c.outcome === 'over-blocked' && escaped.has(c.context),
      );
      expect(wrong).toEqual([]);
    });

    // Two kinds of block are right although the engine's fingerprint did not
    // move, and are counted and set aside. A value that is also a piece of
    // the query the developer wrote (`--` in a query with a comment) is
    // found there too, and that place does span tokens; docs/limits.md lists
    // it under false positives. A value with a line break in a line comment
    // ends that comment; when it goes on with another comment the tree is
    // the same, but the value did leave the place it was written in.
    it('never blocks a value the engine reads as one literal', () => {
      const written = new Map(subject.contexts.map((c) => [c.id, c.template(MARKER)]));
      const explained = (c: Case) =>
        written.get(c.context)?.includes(c.value.trim()) ||
        (c.context.endsWith('-comment') && /[\r\n]/.test(c.value)) ||
        suite.explained?.(c) === true;
      const overBlocked = report.disagreements.filter((c) => c.outcome === 'over-blocked');
      console.log(`over-blocked, explained or not: ${overBlocked.length}`);
      expect(overBlocked.filter((c) => !explained(c))).toEqual([]);
    });
  });
}
