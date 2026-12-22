import type { Token } from '../../../../packages/core/src/detect/sql/token.ts';

const WORDS: [RegExp, string][] = [
  [/^(?:or|and|xor)$/i, 'adds a condition'],
  [/^(?:union|intersect|except)$/i, 'adds a query'],
  [
    /^(?:drop|delete|update|insert|alter|create|truncate|grant|replace|copy|call|exec)$/i,
    'a new command',
  ],
  [/^(?:sleep|pg_sleep|benchmark)$/i, 'makes it wait'],
];

/** What a piece of the value does in the query, in words short enough for a phone. */
export function labelOf(token: Token, text: string): string | undefined {
  if (token.kind === 'comment') return text.startsWith('/*') ? 'a comment' : 'hides the rest';
  if (text === ';') return 'ends the query';
  if (token.kind !== 'word') return undefined;
  return WORDS.find(([pattern]) => pattern.test(text))?.[1];
}
