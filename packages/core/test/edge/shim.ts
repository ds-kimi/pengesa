// A small stand-in for the parts of vitest the core tests use, so the same
// test files can run inside the Edge VM and workerd, where vitest cannot.
// Assertions are vitest's own (`@vitest/expect`), so they behave the same.
import {
  ASYMMETRIC_MATCHERS_OBJECT,
  chai,
  type ExpectStatic,
  getState,
  JestAsymmetricMatchers,
  JestChaiExpect,
  JestExtend,
  setState,
} from '@vitest/expect';

chai.use(JestExtend);
chai.use(JestChaiExpect);
chai.use(JestAsymmetricMatchers);

type TestFn = () => unknown;
interface Case {
  name: string;
  fn: TestFn;
  skip: boolean;
}
export interface SuiteResult {
  passed: number;
  skipped: number;
  failed: Array<{ name: string; error: string }>;
}

const cases: Case[] = [];
const path: string[] = [];

export function describe(name: string, fn: () => void): void {
  path.push(name);
  fn();
  path.pop();
}

function add(name: string, fn: TestFn, skip: boolean): void {
  cases.push({ name: [...path, name].join(' > '), fn, skip });
}

export const it = Object.assign((name: string, fn: TestFn) => add(name, fn, false), {
  skipIf: (condition: unknown) => (name: string, fn: TestFn) => add(name, fn, Boolean(condition)),
  // As in vitest: a row that is a list is spread over the arguments.
  each: (rows: readonly unknown[]) => (name: string, fn: (...row: never[]) => unknown) => {
    for (const row of rows) {
      const args = Array.isArray(row) ? row : [row];
      add(name.replace('%s', String(args[0])), () => fn(...(args as never[])), false);
    }
  },
});
export const test = it;

export const expect: ExpectStatic = ((value: unknown, message?: string) => {
  const { assertionCalls } = getState(expect);
  setState({ assertionCalls: assertionCalls + 1 }, expect);
  return chai.expect(value, message);
}) as ExpectStatic;
Object.assign(expect, chai.expect);
Object.assign(expect, (globalThis as Record<symbol, unknown>)[ASYMMETRIC_MATCHERS_OBJECT]);
setState(
  { assertionCalls: 0, isExpectingAssertions: false, expectedAssertionsNumber: null },
  expect,
);

/** Runs every registered test in order. */
export async function runAll(): Promise<SuiteResult> {
  const result: SuiteResult = { passed: 0, skipped: 0, failed: [] };
  for (const c of cases) {
    if (c.skip) {
      result.skipped++;
      continue;
    }
    try {
      await c.fn();
      result.passed++;
    } catch (error) {
      result.failed.push({ name: c.name, error: String((error as Error)?.stack ?? error) });
    }
  }
  return result;
}
