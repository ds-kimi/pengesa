/** What the home page claims, each with the file that shows it. `source` holds each `proof` word for word. */
export interface Measure {
  question: string;
  answer: string;
  source: string;
  proof: string[];
}

export const measures: Measure[] = [
  {
    question: 'Does it see the injections that the databases see?',
    answer:
      'Tried with 954,448 cases on Postgres 17, 867,740 on MySQL 8.4 and 694,080 on SQLite, each judged by the engine itself. It missed no value that became more than one token. It does not look at values that stay one token.',
    source: 'docs/benchmarks.md',
    proof: [
      '| Cases | 954,448 | 867,740 | 694,080 |',
      '(**a bypass**) | **0** | **0** | **0** |',
      '| Engine: changed. Check: silent, one token | 535 | 326 | 370 |',
    ],
  },
  {
    question: 'Does it block normal use?',
    answer:
      'Three open source apps ran in block mode: hackathon-starter (363 requests), Umami (606) and Payload (242). None was blocked, after one mistake was found and fixed. All three send their values as parameters.',
    source: 'docs/benchmarks.md',
    proof: [
      '| 363 | 1,077 MongoDB, 331 `fs`, 33 connections, 10 compiled functions | **0** |',
      '| 606 | 5,047 queries, 1,320 `fs`, 3 connections, 469 compiled functions and scripts | **0** |',
      '| 242 | 2,996 queries, 571 `fs`, 6 connections, 1 command, 8 compiled functions and scripts | **0** |',
      'The first pass, on 2026-12-19, was not clean.',
      'the three applications parameterise their queries',
    ],
  },
  {
    question: 'Can one get past it?',
    answer:
      'Yes. Of 103 attempts on the finished product, 48 were caught as they came. 48 got through and were fixed. 7 still get through, and are written down as limits.',
    source: 'docs/bypass-log.md',
    proof: [
      '103 attempts',
      '48 were caught as they came, 48 got through and were fixed, 7 are limits',
    ],
  },
  {
    question: 'Can an agent write the rules of my app?',
    answer:
      'In part. On a small clinic app it had never seen, with 10 planted holes, the built-in rules stopped none and the detectors written by the agent stopped 6. All 10 normal visits worked. One run, one model.',
    source: 'docs/forge-results.md',
    proof: [
      '6 of 10 planted attacks were stopped, and 10 of 10 normal visits were served',
      'The built-in rules alone stop none of the ten',
    ],
  },
  {
    question: 'Does it slow the app down?',
    answer: '0.024 ms for a GET request with a query, a cookie and a referer, on an Apple M5.',
    source: 'docs/benchmarks.md',
    proof: ['| GET with a query, a cookie and a referer | 0.024 ms |', 'Apple M5'],
  },
];

/** From `docs/limits.md`. */
export const limits: string[] = [
  'A correct query for the row of somebody else looks like any other query. Without a detector written for your app, it passes.',
  'A value that comes back from storage is checked only where you mark it with untrusted().',
  'A value that the app cuts, reverses or decrypts before the query is not found in it.',
  'On an Edge runtime only the requests are checked. The queries, commands, files and connections need Node.',
  'It does not stop a flood of traffic, and it does not replace a fix in your code.',
];

export const install = 'npm install pengesa\nnpx pengesa init';

export const agentPrompt =
  'Run `npm install pengesa` and `npx pengesa skills --yes`, then use the pengesa-setup skill to set pengesa up in this app. Keep it in monitor mode, and show me what `npx pengesa doctor` answers.';

// From docs/guides/forge.md, where a test runs it.
export const detector = `import { ownedBy } from 'pengesa';

export default ownedBy({
  id: 'app.invoice-owner',
  routes: ['GET /api/invoices/:id'],
  table: 'invoices',
  column: 'owner_id',
  why: 'An invoice is read by somebody it was not sent to',
});`;

// From README.md.
export const proof = `$ npx pengesa forge check
  proved     app.invoice-owner  pengesa/detectors/invoice-owner.js
             2 attacks caught, 2 that nothing else refuses; 5 normal cases let through`;
