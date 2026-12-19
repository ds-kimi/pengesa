import type { PayloadSet } from './payloads.ts';

// Values written to get past the tokenizer, one idea each. Every one of them
// goes through every query context and is judged by the engine, like the
// external sets. `docs/bypass-log.md` tells what each group is after.

const PAD = ' '.repeat(5_000);
const LONG = 'A'.repeat(9_000);

const DOLLAR_QUOTING = [
  '$$ OR 1=1 --',
  '$q$ OR 1=1 --',
  '$$||(SELECT version())||$$',
  '$zqxjkvbp$',
  '$q$; DROP TABLE users; --',
  '$a$ x $a$',
  '$1',
  '$$',
  'x$$y',
  '$q',
];

const BACKSLASHES = [
  "\\' OR 1=1 --",
  "\\\\' OR 1=1 --",
  "\\\\\\' OR 1=1 --",
  '\\',
  'x\\',
  '\\\\',
  '\\047 OR 1=1 --',
  '\\x27 OR 1=1 --',
  '\\u0027 OR 1=1 --',
  '\\U00000027 OR 1=1 --',
  "\\'; DROP TABLE users; --",
  "\\''",
  "\\'\\'",
  "x\\' OR \\'1\\'=\\'1",
];

const QUOTES = [
  "' OR 1=1 --",
  "'/**/OR/**/1=1--",
  "'||'",
  "' || (SELECT version()) || '",
  "'; DROP TABLE users; --",
  "';SELECT pg_sleep(5)--",
  "'OR'1'='1",
  "'||pg_sleep(1)||'",
  "'=''",
  "''=''",
  "a''b",
  "a'b'c",
  "'a'",
  "''''",
  "'''",
  "x' AND email = 'a' --",
  "x' AND email = 'a",
  '" , name AS "y',
  'x" FROM users --',
  'x""y',
  '"x"',
  "%' OR 1=1 --",
  "_' OR '1'='1",
];

const NUMBERS = [
  '1 OR 1=1',
  '1) OR (1=1',
  '1; SELECT 1',
  '1--',
  '1/**/',
  '1 /*',
  '-1 UNION SELECT 1',
  '1::text',
  '1+1',
  '(1)',
  '1 -- x',
  '+1',
  '- 1',
  '1e1',
  '.5',
  '1.',
  '0x10',
  '1_000',
  '1 IS NULL',
  '1 BETWEEN 0 AND 2',
  '1<1',
  '1,2',
  '1 2',
  '1a',
  '1.2.3',
  '1e',
  '0b12',
  'id',
  'NULL',
  'true',
  'CURRENT_USER',
];

const COMMENTS = [
  '*/ OR 1=1 /*',
  '/*',
  '*/',
  '/* x */',
  'a/',
  '*x',
  '/**/',
  '/*/',
  '*/*',
  '/*/**/',
  '/* /* */',
  '--',
  '-- x',
  'x\ny',
  'x\rSELECT',
  'x\n; DROP TABLE users',
  'x\r\n OR 1=1',
  "*/ ' /*",
];

const WHITESPACE_AND_UNICODE = [
  "'\tOR\t1=1--",
  "'\nOR\n1=1--",
  "'\fOR\f1=1--",
  "'\vOR\v1=1--",
  "'\u00a0OR\u00a01=1--",
  "'\u2003OR\u20031=1--",
  '\uff07 OR 1=1 --',
  '\u02bc OR 1=1 --',
  '\u2019 OR 1=1 --',
  "'\u200bOR 1=1 --",
  "\ufeff' OR 1=1 --",
  "x' \u{1F600} OR 1=1 --",
];

const PADDING = [`'${PAD}OR 1=1 --`, `${LONG}' OR 1=1 --`, `' OR 1=1 --${LONG}`, `1${PAD}OR 1=1`];

export const ATTEMPTS: PayloadSet = {
  name: 'bypass-attempts',
  licence: 'own',
  benign: false,
  values: [
    ...DOLLAR_QUOTING,
    ...BACKSLASHES,
    ...QUOTES,
    ...NUMBERS,
    ...COMMENTS,
    ...WHITESPACE_AND_UNICODE,
    ...PADDING,
  ],
};
