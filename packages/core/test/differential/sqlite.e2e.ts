import type { Case } from './compare.ts';
import { sqliteSubject } from './sqlite-oracle.ts';
import { describeDifferential } from './suite.ts';

// `node:sqlite` ships with Node 22.5 and later; older versions skip.
const sqlite = await import('node:sqlite').catch(() => undefined);

const BARE = new Set(['number', 'in-list', 'bare-text', 'limit']);

// One constant or one name, with a pattern the tokenizer does not share.
const SINGLE =
  /^(?:[+-]?\s*(?:\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?|0x[0-9a-f]+)|x?'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|[\w$]+)$/i;

/**
 * Blocks the bytecode cannot confirm, because the change compiles to the
 * same program. Written bare, a value that is more than one constant or
 * name added tokens even when they left no code behind: a comment, a pair
 * of parentheses, an operand the optimizer folded away (`0 AND 3`). In a
 * block comment, a value with a closer ended the comment and opened
 * another. One attempt closes the string and writes the rest of the
 * template again.
 */
function explained(c: Case): boolean {
  if (BARE.has(c.context)) return !SINGLE.test(c.value.trim());
  if (c.context.startsWith('block-comment')) return c.value.includes('*/');
  return c.value.includes("AND email = 'a'");
}

describeDifferential('sqlite', {
  explained,
  unavailable: sqlite ? undefined : 'needs node:sqlite',
  async start() {
    return { subject: sqliteSubject(sqlite as typeof import('node:sqlite')), stop() {} };
  },
});
