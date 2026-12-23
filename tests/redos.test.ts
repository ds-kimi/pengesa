import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { constructedRegexes, type FoundRegex, literalRegexes } from './support/regexes.ts';

// Every regular expression in the repo is run against long inputs made to
// provoke backtracking: runs of each character it mentions, of each pair of
// them, and of each word, with an ending that makes the match fail late.
// A linear-time expression answers in well under a millisecond; one that
// goes quadratic on any of them takes seconds at this length.

const LENGTH = 20_000;
/** Generous for a loaded CI machine, far below what a quadratic match takes. */
const LIMIT_MS = 250;
const ALWAYS = [' ', '\t', '\n', 'a', '1', '_', "'", '"', '/', '\\', '.', '-', '$', '{', '<', '('];
/** What opens a template or a tag: patterns that start with one try nothing without it. */
const OPENERS = ['{{', '<%', '${', '<a '];
const ENDINGS = ['', '!', '\u0000', '>', ')', '}'];

/** Characters and words the expression mentions, which is where its loops are. */
function alphabet(source: string): { chars: string[]; words: string[] } {
  const chars = [...new Set([...ALWAYS, ...source.replace(/\\[a-zA-Z]/g, '')])].slice(0, 28);
  const words = [...new Set(source.match(/[A-Za-z_]{2,}/g) ?? [])].slice(0, 12);
  return { chars, words };
}

function inputsFor(source: string): string[] {
  const { chars, words } = alphabet(source);
  const units = [...chars, ...words, ...words.map((word) => `${word} `)];
  for (const a of chars.slice(0, 14))
    for (const b of chars.slice(0, 14)) if (a !== b) units.push(a + b);
  const inputs: string[] = [];
  for (const unit of units) {
    const run = unit.repeat(Math.ceil(LENGTH / unit.length));
    // `~` stands for text before the run, without which `^` in one branch
    // matches at once and the slow branch is never tried.
    const openers = OPENERS.filter((opener) => source.replaceAll('\\', '').includes(opener.trim()));
    for (const lead of ['', '~', ...openers, ...words.slice(0, 3)]) inputs.push(lead + run);
  }
  return inputs;
}

function timed(regex: RegExp, input: string): number {
  regex.lastIndex = 0;
  const started = performance.now();
  regex.test(input);
  return performance.now() - started;
}

/** The slowest input for `regex`, with the time it took. */
function slowest({ regex }: FoundRegex): { ms: number; input: string } {
  let worst = { ms: 0, input: '' };
  for (const body of inputsFor(regex.source)) {
    for (const ending of ENDINGS) {
      const input = body + ending;
      let ms = timed(regex, input);
      // A machine that stops for a moment is slow once. A quadratic match is slow each time.
      for (let again = 0; again < 2 && ms > LIMIT_MS; again++)
        ms = Math.min(ms, timed(regex, input));
      if (ms > worst.ms) worst = { ms, input: `${input.slice(0, 24)}... x${input.length}` };
      if (ms > LIMIT_MS) return worst;
    }
  }
  return worst;
}

describe('regular expressions', async () => {
  const root = join(import.meta.dirname, '..');
  const literal = literalRegexes(root);
  const constructed = await constructedRegexes(async () => {
    await import('../packages/core/src/index.ts');
    await import('../packages/rules/src/index.ts');
    await import('../packages/node/src/index.ts');
  });
  const unique = new Map<string, FoundRegex>();
  for (const found of [...literal, ...constructed]) unique.set(`${found.regex}`, found);

  it('finds the expressions of the detectors', () => {
    expect(literal.length).toBeGreaterThan(50);
    expect(constructed.length).toBeGreaterThan(5);
  });

  it('none goes slow on adversarial input', { timeout: 300_000 }, () => {
    const slow: string[] = [];
    for (const found of unique.values()) {
      const worst = slowest(found);
      if (worst.ms > LIMIT_MS) {
        slow.push(`${found.where} ${found.regex} took ${worst.ms.toFixed(0)} ms on ${worst.input}`);
      }
    }
    expect(slow).toEqual([]);
  });
});
