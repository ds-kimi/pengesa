import type { QueryContext } from './contexts.ts';

// The places a request value can land in a MySQL query. By default a
// backslash escapes inside '...' and "..."; the `nbe/` contexts run with
// NO_BACKSLASH_ESCAPES, where it does not.

const MARKER = 'zqxjkvbp';
const NUMBERS = ['1', '1.5', '99999999999', "'1'"] as const;
const TEXT = [MARKER] as const;

const doubled = (quote: string) => (v: string) => v.replaceAll(quote, quote + quote);
const doubleBackslashes = (v: string) => v.replaceAll('\\', '\\\\');
const addSlashes = (v: string) =>
  doubleBackslashes(v).replaceAll("'", "\\'").replaceAll('"', '\\"');

const where = (expr: string) => `SELECT id FROM users WHERE ${expr} AND email = 'a'`;
const plain = (v: string) => where(`name = '${v}'`);
const double = (v: string) => where(`name = "${v}"`);
// No space before a quoted name: the operator must not take its backtick.
const tight = (v: string) => where(`\`id\`=\`id\` AND name='${v}'`);
const commented = (comment: string) =>
  `SELECT id FROM users WHERE email = 'a' ${comment} AND id = 1`;
const alias = (v: string) => `SELECT id AS \`${v}\` FROM users WHERE email = 'a'`;
// The digest prints a name with its doubled backticks undone, a name too
// long for it as `...`, and nothing at all for a name it cannot convert
// (characters outside the Basic Multilingual Plane).
const NAME = {
  marker: `\`${MARKER}\` `,
  shown: (written: string) => [`\`${written.replaceAll('``', '`')}\` `, '...', ''],
};

export const MYSQL_CONTEXTS: readonly QueryContext[] = [
  { id: 'string', template: plain, baselines: TEXT },
  { id: 'string-after-name', template: tight, baselines: TEXT },
  { id: 'double-string', template: double, baselines: TEXT },
  { id: 'like', template: (v) => where(`name LIKE '%${v}%'`), baselines: TEXT },
  { id: 'number', template: (v) => where(`id = ${v}`), baselines: NUMBERS },
  { id: 'in-list', template: (v) => where(`id IN (${v})`), baselines: NUMBERS },
  { id: 'bare-text', template: (v) => where(`name = ${v}`), baselines: [`'${MARKER}'`] },
  {
    id: 'limit',
    template: (v) => `SELECT id FROM users ORDER BY id LIMIT ${v} OFFSET 0`,
    baselines: ['1'],
  },
  { id: 'identifier', template: alias, baselines: TEXT, ...NAME },
  { id: 'block-comment', template: (v) => commented(`/* ${v} */`), baselines: TEXT },
  { id: 'block-comment-tight', template: (v) => commented(`/*${v}*/`), baselines: TEXT },
  { id: 'dash-comment', template: (v) => commented(`-- ${v}\n`), baselines: TEXT },
  { id: 'hash-comment', template: (v) => commented(`# ${v}\n`), baselines: TEXT },
  { id: 'string/quotes-doubled', template: plain, escape: doubled("'"), baselines: TEXT },
  { id: 'string/escaped', template: plain, escape: addSlashes, baselines: TEXT, escaped: true },
  {
    id: 'string/escape-literal',
    template: plain,
    escape: (v) => doubled("'")(doubleBackslashes(v)),
    baselines: TEXT,
    escaped: true,
  },
  {
    id: 'double-string/escaped',
    template: double,
    escape: addSlashes,
    baselines: TEXT,
    escaped: true,
  },
  {
    id: 'identifier/backticks-doubled',
    template: alias,
    escape: doubled('`'),
    baselines: TEXT,
    escaped: true,
    ...NAME,
  },
  { id: 'nbe/string', template: plain, baselines: TEXT, backslashEscapes: false },
  {
    id: 'nbe/quotes-doubled',
    template: plain,
    escape: doubled("'"),
    baselines: TEXT,
    backslashEscapes: false,
    escaped: true,
  },
  {
    id: 'nbe/escaped',
    template: plain,
    escape: addSlashes,
    baselines: TEXT,
    backslashEscapes: false,
  },
];

export const MYSQL_SCHEMA = `
CREATE TABLE users (id int PRIMARY KEY, name text, email text);
INSERT INTO users VALUES (1, 'ada', 'ada@example.com'), (2, 'bob', 'bob@example.com');
`;
