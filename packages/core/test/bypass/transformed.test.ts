import { describe, expect, it } from 'vitest';
import { buildCandidates, detectSqlInjection, MAX_CANDIDATES } from '../../src/index.ts';

// Bypass attempts that rely on what the application does to a value between
// the request and the query. `sent` is what the client sends, `used` is what
// the application writes into the query. `caught: false` marks a documented
// limit (docs/limits.md): the test then pins the behaviour, so a change to it
// is noticed.

interface Attempt {
  name: string;
  sent: string[];
  used: string;
  caught: boolean;
  /** Written without quotes around it, as a number or a column would be. */
  bare?: boolean;
}

const PAYLOAD = "' OR 1=1 --";
const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');

const ATTEMPTS: Attempt[] = [
  { name: 'sent as it is', sent: [PAYLOAD], used: PAYLOAD, caught: true },
  { name: 'percent-encoded twice', sent: ['%2527%20OR%201=1%20--'], used: PAYLOAD, caught: true },
  {
    name: 'percent-encoded three times',
    sent: ['%252527%2520OR%25201=1'],
    used: "' OR 1=1",
    caught: true,
  },
  { name: 'unicode escape', sent: ['\\u0027 OR 1=1 --'], used: PAYLOAD, caught: true },
  {
    name: 'in a JSON value, behind hundreds of other fields',
    sent: [JSON.stringify({ ...Array.from({ length: 300 }, (_, i) => i), name: PAYLOAD })],
    used: PAYLOAD,
    caught: true,
  },
  {
    name: 'made long with blanks the application trims',
    sent: [PAYLOAD + ' '.repeat(9_000)],
    used: PAYLOAD,
    caught: true,
  },
  { name: 'HTML entity', sent: ['&#39; OR 1=1 --'], used: PAYLOAD, caught: true },
  { name: 'HTML hex entity', sent: ['&#x27; OR 1=1 --'], used: PAYLOAD, caught: true },
  { name: 'base64', sent: [b64(PAYLOAD)], used: PAYLOAD, caught: true },
  {
    name: 'base64url',
    sent: [b64("' OR 1>0 --??").replace(/\+/g, '-').replace(/\//g, '_')],
    used: "' OR 1>0 --??",
    caught: true,
  },
  {
    name: 'JSON in a parameter',
    sent: [JSON.stringify({ name: PAYLOAD })],
    used: PAYLOAD,
    caught: true,
  },
  {
    name: 'base64 of JSON, as a cursor is',
    sent: [b64(JSON.stringify({ id: PAYLOAD, page: 2 }))],
    used: PAYLOAD,
    caught: true,
  },
  {
    name: 'base64 of percent-encoded text, as btoa(encodeURIComponent()) gives',
    sent: [b64(encodeURIComponent(PAYLOAD))],
    used: PAYLOAD,
    caught: true,
  },
  {
    name: 'base64 in a field of a JSON parameter',
    sent: [JSON.stringify({ q: b64(PAYLOAD) })],
    used: PAYLOAD,
    caught: true,
  },
  {
    name: 'base64 with a character that Buffer.from skips',
    sent: [`${b64(PAYLOAD).slice(0, 5)}!${b64(PAYLOAD).slice(5)}`],
    used: PAYLOAD,
    caught: true,
  },
  {
    name: 'base64 with a control character after the payload',
    sent: [b64(`${PAYLOAD}\x01`)],
    used: `${PAYLOAD}\x01`,
    caught: true,
  },
  {
    name: 'JSON in a parameter, behind 9 kB in another field',
    sent: [JSON.stringify({ pad: 'A'.repeat(9_000), name: PAYLOAD })],
    used: PAYLOAD,
    caught: true,
  },
  {
    name: 'base64 of three bytes',
    sent: [b64("'='")],
    used: "'='",
    caught: false,
  },
  {
    name: 'JSON array in a parameter',
    sent: [JSON.stringify(['a', PAYLOAD])],
    used: PAYLOAD,
    caught: true,
  },
  {
    name: 'JSON key used as a column',
    sent: [JSON.stringify({ 'id; DROP TABLE users --': 1 })],
    used: 'id; DROP TABLE users --',
    caught: true,
    bare: true,
  },
  { name: 'lowercased by the app', sent: ["' Or 1=1 --"], used: "' or 1=1 --", caught: true },
  { name: 'uppercased by the app', sent: ["' or 1=1 --"], used: "' OR 1=1 --", caught: true },
  { name: 'trimmed by the app', sent: [`   ${PAYLOAD}   `], used: PAYLOAD, caught: true },
  {
    name: 'whitespace collapsed by the app',
    sent: ["'   OR \t 1=1  --"],
    used: "' OR 1=1 --",
    caught: true,
  },
  {
    name: 'NFKC turns a fullwidth quote into a quote',
    sent: ['\uff07 OR 1=1 --'],
    used: PAYLOAD,
    caught: true,
  },
  { name: 'two parameters joined', sent: ["' OR", ' 1=1 --'], used: PAYLOAD, caught: true },
  {
    name: 'array joined with commas',
    sent: ['1', '2) OR (1=1'],
    used: '1,2) OR (1=1',
    caught: true,
    bare: true,
  },
  {
    name: 'LIKE wildcards escaped, quotes not',
    sent: ["50%' OR 1=1 --"],
    used: "50\\%' OR 1=1 --",
    caught: true,
  },
  { name: 'quotes escaped with a backslash', sent: [PAYLOAD], used: "\\' OR 1=1 --", caught: true },
  {
    name: 'only the payload half of a longer value',
    sent: [`ada${PAYLOAD}`],
    used: `ada${PAYLOAD}`,
    caught: true,
  },
  {
    name: 'truncated to 8 characters',
    sent: ["' OR 1=1 -- and padding"],
    used: "' OR 1=1",
    caught: false,
  },
  {
    name: 'split on a separator, one part used',
    sent: ["a|' OR 1=1 --"],
    used: PAYLOAD,
    caught: false,
  },
  {
    name: 'hex-decoded by the app',
    sent: [Buffer.from(PAYLOAD).toString('hex')],
    used: PAYLOAD,
    caught: false,
  },
  {
    name: 'a claim of a JWT, taken out by the app',
    sent: [
      `eyJhIjoxfQ.${Buffer.from(JSON.stringify({ name: PAYLOAD })).toString('base64url')}.c2ln`,
    ],
    used: PAYLOAD,
    caught: false,
  },
  {
    name: 'reversed by the app',
    sent: [[...PAYLOAD].reverse().join('')],
    used: PAYLOAD,
    caught: false,
  },
  {
    name: 'a filter removed a word and joined the rest',
    sent: ["' O--R 1=1"],
    used: "' OR 1=1",
    caught: false,
  },
  // The query fails, but the condition after the value is already text.
  { name: 'one character: the lone quote probe', sent: ["'"], used: "'", caught: true },
  {
    name: 'one character: the lone quote probe, bare',
    sent: ["'"],
    used: "'",
    bare: true,
    caught: false,
  },
];

const query = (used: string) => `SELECT id FROM users WHERE name = '${used}' AND email = 'a'`;
const bareQuery = (used: string) => `SELECT id FROM users WHERE id IN (${used}) AND email = 'a'`;
const values = (sent: string[]) =>
  sent.map((value) => ({ source: 'query' as const, key: 'q', value }));

describe('bypass attempts through transformed input', () => {
  for (const attempt of ATTEMPTS) {
    it(`${attempt.caught ? 'catches' : 'documented limit'}: ${attempt.name}`, () => {
      const sql = attempt.bare ? bareQuery(attempt.used) : query(attempt.used);
      const found = detectSqlInjection(sql, buildCandidates(values(attempt.sent)));
      expect(found !== undefined).toBe(attempt.caught);
    });
  }
});

describe('bypass attempts through padding', () => {
  const junk = (n: number) => Array.from({ length: n }, (_, i) => `%2527junk${i}`);

  it('catches a payload sent after thousands of other values', () => {
    const sent = [...junk(MAX_CANDIDATES - 1), PAYLOAD];
    expect(detectSqlInjection(query(PAYLOAD), buildCandidates(values(sent)))).toBeDefined();
  });

  it('documented limit: a transformed form of a value past the cap', () => {
    const sent = [...junk(MAX_CANDIDATES - 1), '%2527 OR 1=1 --'];
    expect(detectSqlInjection(query(PAYLOAD), buildCandidates(values(sent)))).toBeUndefined();
  });

  it('catches a payload behind megabytes of padding in one value', () => {
    const sent = [`${'A'.repeat(2_000_000)}${PAYLOAD}`];
    expect(
      detectSqlInjection(query(sent[0] as string), buildCandidates(values(sent))),
    ).toBeDefined();
  });
});
