// The places a request value can land in a query, each with the literals that
// stand for "a value that stayed a value" there. The engine's fingerprint of
// the query with one of those literals is what "structure unchanged" means.

export interface QueryContext {
  id: string;
  /** The query around the text the application writes into it. */
  template(written: string): string;
  /** What the application does to the value first; nothing when absent. */
  escape?(value: string): string;
  /** Literals, written as they are, whose fingerprints count as unchanged. */
  baselines: readonly string[];
  /**
   * Run in a session where a backslash escapes in a plain string, or where
   * it does not; left out, the engine's default applies.
   */
  backslashEscapes?: boolean;
  /**
   * True when `escape` is correct for the session and the place, so the
   * engine can never report a change and any block is a false positive.
   */
  escaped?: boolean;
  /**
   * The ways the engine's fingerprint may show the written text where it
   * stays visible (a name), when that is not the text itself.
   */
  shown?(written: string): string[];
  /** What stands for the value in a baseline fingerprint; the marker by default. */
  marker?: string;
}

const MARKER = 'zqxjkvbp';
const NUMBERS = ['1', '1.5', '99999999999', "'1'"] as const;
const TEXT = [MARKER] as const;

const doubleQuotes = (v: string) => v.replaceAll("'", "''");
const doubleBackslashes = (v: string) => v.replaceAll('\\', '\\\\');
const addSlashes = (v: string) => doubleBackslashes(v).replaceAll("'", "\\'");

// Every query continues after the value. A value that comments out the rest
// then changes the tree, instead of leaving a query that happens to be whole.
const where = (expr: string) => `SELECT id FROM users WHERE ${expr} AND email = 'a'`;
const plain = (v: string) => where(`name = '${v}'`);
const eString = (v: string) => where(`name = E'${v}'`);
// The comment sits where a stray word is a syntax error. After a column it
// would be read as an alias, which the engine leaves out of its identifier.
const commented = (comment: string) =>
  `SELECT id FROM users WHERE email = 'a' ${comment} AND id = 1`;
const alias = (v: string) => `SELECT id AS "${v}" FROM users WHERE email = 'a'`;

export const CONTEXTS: readonly QueryContext[] = [
  { id: 'string', template: plain, baselines: TEXT },
  { id: 'like', template: (v) => where(`name LIKE '%${v}%'`), baselines: TEXT },
  { id: 'number', template: (v) => where(`id = ${v}`), baselines: NUMBERS },
  { id: 'in-list', template: (v) => where(`id IN (${v})`), baselines: NUMBERS },
  { id: 'bare-text', template: (v) => where(`name = ${v}`), baselines: [`'${MARKER}'`] },
  {
    id: 'limit',
    template: (v) => `SELECT id FROM users ORDER BY id LIMIT ${v} OFFSET 0`,
    baselines: ['1', '1.5', '99999999999'],
  },
  { id: 'e-string', template: eString, baselines: TEXT },
  { id: 'dollar', template: (v) => where(`name = $$${v}$$`), baselines: TEXT },
  { id: 'dollar-tag', template: (v) => where(`name = $q$${v}$q$`), baselines: TEXT },
  { id: 'identifier', template: alias, baselines: TEXT },
  { id: 'block-comment', template: (v) => commented(`/* ${v} */`), baselines: TEXT },
  { id: 'block-comment-tight', template: (v) => commented(`/*${v}*/`), baselines: TEXT },
  { id: 'line-comment', template: (v) => commented(`-- ${v}\n`), baselines: TEXT },
  {
    id: 'string/quotes-doubled',
    template: plain,
    escape: doubleQuotes,
    baselines: TEXT,
    escaped: true,
  },
  { id: 'e-string/quotes-doubled', template: eString, escape: doubleQuotes, baselines: TEXT },
  {
    id: 'e-string/escape-literal',
    template: eString,
    escape: (v) => doubleQuotes(doubleBackslashes(v)),
    baselines: TEXT,
    escaped: true,
  },
  { id: 'string/addslashes', template: plain, escape: addSlashes, baselines: TEXT },
  {
    id: 'identifier/quotes-doubled',
    template: alias,
    escape: (v) => v.replaceAll('"', '""'),
    baselines: TEXT,
    escaped: true,
  },
  { id: 'scs-off/string', template: plain, baselines: TEXT, backslashEscapes: true },
  {
    id: 'scs-off/quotes-doubled',
    template: plain,
    escape: doubleQuotes,
    baselines: TEXT,
    backslashEscapes: true,
  },
  {
    id: 'scs-off/addslashes',
    template: plain,
    escape: addSlashes,
    baselines: TEXT,
    backslashEscapes: true,
    escaped: true,
  },
  {
    id: 'scs-off/national-addslashes',
    template: (v) => where(`name = N'${v}'`),
    escape: addSlashes,
    baselines: TEXT,
    backslashEscapes: true,
    escaped: true,
  },
];

export const SCHEMA = `
CREATE EXTENSION pg_stat_statements;
CREATE TABLE users (id int PRIMARY KEY, name text, email text);
INSERT INTO users VALUES (1, 'ada', 'ada@example.com'), (2, 'bob', 'bob@example.com');
`;
