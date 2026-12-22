import type { QueryContext } from './contexts.ts';

// The places a request value can land in an SQLite query.

const MARKER = 'zqxjkvbp';
const NUMBERS = ['1', '1.5', '99999999999', "'1'"] as const;
const TEXT = [MARKER] as const;

const doubled = (quote: string) => (v: string) => v.replaceAll(quote, quote + quote);
const addSlashes = (v: string) => v.replaceAll('\\', '\\\\').replaceAll("'", "\\'");

const where = (expr: string) => `SELECT id FROM users WHERE ${expr} AND email = 'a'`;
const plain = (v: string) => where(`name = '${v}'`);
// No space before a quoted name: the operator must not take its backtick.
const tight = (v: string) => where(`\`id\`=\`id\` AND name='${v}'`);
const commented = (comment: string) =>
  `SELECT id FROM users WHERE email = 'a' ${comment} AND id = 1`;
const alias = (open: string, close: string) => (v: string) =>
  `SELECT id AS ${open}${v}${close} FROM users WHERE email = 'a'`;
// The oracle prints a column name as it would be written in double quotes.
const asDoubleQuoted = (undo: string) => (written: string) => [
  written.replaceAll(undo + undo, undo).replaceAll('"', '""'),
];

export const SQLITE_CONTEXTS: readonly QueryContext[] = [
  { id: 'string', template: plain, baselines: TEXT },
  { id: 'string-after-name', template: tight, baselines: TEXT },
  { id: 'like', template: (v) => where(`name LIKE '%${v}%'`), baselines: TEXT },
  { id: 'number', template: (v) => where(`id = ${v}`), baselines: NUMBERS },
  { id: 'in-list', template: (v) => where(`id IN (${v})`), baselines: NUMBERS },
  { id: 'bare-text', template: (v) => where(`name = ${v}`), baselines: [`'${MARKER}'`] },
  {
    id: 'limit',
    template: (v) => `SELECT id FROM users ORDER BY id LIMIT ${v} OFFSET 0`,
    baselines: ['1', '1.5', '99999999999'],
  },
  { id: 'identifier', template: alias('"', '"'), baselines: TEXT },
  {
    id: 'identifier-backtick',
    template: alias('`', '`'),
    baselines: TEXT,
    shown: asDoubleQuoted('`'),
  },
  {
    id: 'identifier-bracket',
    template: alias('[', ']'),
    baselines: TEXT,
    shown: (written) => [written.replaceAll('"', '""')],
  },
  { id: 'block-comment', template: (v) => commented(`/* ${v} */`), baselines: TEXT },
  { id: 'block-comment-tight', template: (v) => commented(`/*${v}*/`), baselines: TEXT },
  { id: 'line-comment', template: (v) => commented(`-- ${v}\n`), baselines: TEXT },
  {
    id: 'string/quotes-doubled',
    template: plain,
    escape: doubled("'"),
    baselines: TEXT,
    escaped: true,
  },
  { id: 'string/addslashes', template: plain, escape: addSlashes, baselines: TEXT },
  {
    id: 'identifier/quotes-doubled',
    template: alias('"', '"'),
    escape: doubled('"'),
    baselines: TEXT,
    escaped: true,
  },
  {
    id: 'identifier-backtick/doubled',
    template: alias('`', '`'),
    escape: doubled('`'),
    baselines: TEXT,
    escaped: true,
    shown: asDoubleQuoted('`'),
  },
];

export const SQLITE_SCHEMA = `
CREATE TABLE users (id integer PRIMARY KEY, name text, email text);
INSERT INTO users VALUES (1, 'ada', 'ada@example.com'), (2, 'bob', 'bob@example.com');
`;
