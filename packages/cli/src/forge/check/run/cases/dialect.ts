import { type DetectorCase, type DetectorKind, stepsOf } from '@pengesa/core';

/** A `?` that stands for a value, in a text with no `$1`, which is how postgres writes one. */
const isOther = (text: string) => /[=(,<>]\s*\?/.test(text) && !/\$\d/.test(text);

/**
 * What to try when cases go wrong and their queries look written for
 * another database than the one they are read for. It is said and not
 * guessed: `?` is an operator in postgres.
 */
export function dialectHint(on: DetectorKind, all: readonly DetectorCase[]): string[] {
  if (on !== 'sql') return [];
  const isUnnamed = all.flatMap(stepsOf).some(({ call }) => {
    const { text, dialect } = (call ?? {}) as { text?: unknown; dialect?: unknown };
    return typeof text === 'string' && !dialect && isOther(text);
  });
  return isUnnamed
    ? [
        "a query with `?` is read as postgres, which writes $1: add dialect: 'sqlite' or 'mysql' next to its text",
      ]
    : [];
}
