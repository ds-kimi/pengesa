import type { QueryValues } from '../../src/index.ts';

export const SETTING = 'app.tenant_id';

/** One text as an app sends it, with the values bound to it. */
export interface Step {
  sql: string;
  values?: QueryValues;
}

export type Random = () => number;

/** Mulberry32: the same sequences on every run, so a failure can be played again. */
export function randomFrom(seed: number): Random {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(random: Random, list: readonly T[]): T =>
  list[Math.floor(random() * list.length)] as T;

const VALUES = ['t1', 't2', 'Acme', "O'Neil", '', '42', 'été', 'a b', ';commit;'];
const NAMES = ['app.tenant_id', 'App.Tenant_ID', '"app"."tenant_id"', '"app.tenant_id"'];
const quoted = (value: string) => `'${value.replaceAll("'", "''")}'`;

const literals = [
  (v: string) => quoted(v),
  (v: string) => `E${quoted(v)}`,
  (v: string) => `$$${v}$$`,
  (v: string) => `$q$${v}$q$::text`,
  (v: string) => `CAST(${quoted(v)} AS text)`,
  (v: string) => `(${quoted(v)})::varchar`,
];

function setStep(random: Random): Step {
  const value = pick(random, VALUES);
  const text = pick(random, literals)(value);
  const local = pick(random, ['true', 'false', "'t'", 'NULL', 'TRUE::boolean']);
  const name = pick(random, NAMES);
  const other = "set_config('app.other', 'zzz', false)";
  return pick(random, [
    { sql: `SELECT set_config('${SETTING}', ${text}, ${local})` },
    { sql: `select ${other}, pg_catalog.set_config('App.tenant_id', ${text}, ${local}) as x` },
    { sql: `SELECT set_config($1, $2, true)`, values: [SETTING, value] },
    { sql: `SELECT set_config($2, $1::text, $3)`, values: [value, SETTING, random() < 0.5] },
    { sql: `SELECT set_config($1, $2, true)`, values: ['app.other', value] },
    { sql: `SELECT set_config('${SETTING}', $1, false)`, values: [null] },
    { sql: `SET ${name} = ${quoted(value)}` },
    { sql: `SET SESSION ${name} TO ${quoted(value)}` },
    { sql: `/* a ; b */ set local ${name} = ${quoted(value)} -- end;` },
    { sql: `SET ${name} = ${pick(random, ['Bare', '"Bare"', '42', 'true', 'DEFAULT', 'on'])}` },
    { sql: `SET LOCAL ${name} TO DEFAULT` },
    { sql: `SET app.other = 'zzz'` },
  ]);
}

const CONTROL = [
  ...[
    'BEGIN',
    'BEGIN',
    'begin work',
    'START TRANSACTION READ WRITE',
    'BEGIN ISOLATION LEVEL SERIALIZABLE',
  ],
  ...[
    'COMMIT',
    'COMMIT',
    'end',
    'COMMIT AND NO CHAIN',
    'COMMIT AND CHAIN',
    'ROLLBACK',
    'ROLLBACK',
    'abort',
  ],
  ...[
    'ROLLBACK WORK AND CHAIN',
    'SAVEPOINT a',
    'SAVEPOINT a',
    'savepoint "A"',
    'SAVEPOINT b',
    'SAVEPOINT A',
  ],
  ...[
    'RELEASE a',
    'RELEASE SAVEPOINT b',
    'ROLLBACK TO a',
    'ROLLBACK TO SAVEPOINT a',
    'rollback transaction to "A"',
  ],
  ...[
    'ROLLBACK TO b',
    `RESET ${SETTING}`,
    'RESET ALL',
    'DISCARD ALL',
    'RESET app.other',
    'DISCARD PLANS',
  ],
];

const PLAIN = [
  ...[
    'SELECT 1',
    'SELECT id FROM one',
    'SELECT now(), count(*) FROM one',
    'SELECT 1/0',
    'SELECT nope',
  ],
  ...[
    'UPDATE one SET id = 1',
    'INSERT INTO one (id) SELECT 1 WHERE false',
    'WITH x (a) AS (SELECT 1) SELECT * FROM x',
  ],
  ...[
    "SELECT 'SET app.tenant_id = 1; COMMIT'",
    'SELECT gen_random_uuid()',
    'SELECT id FROM one FOR UPDATE',
  ],
];

const HIDDEN = [
  `SELECT set_config('${SETTING}', 'x' || 'y', true)`,
  `SELECT set_config('${SETTING}', upper('abc'), false)`,
  `SELECT set_config('app.' || 'tenant_id', 't9', false)`,
  `SELECT set_config('${SETTING}', 'n', false) WHERE false`,
  `SELECT set_config('${SETTING}', 'n', false) FROM one LIMIT 0`,
  `SELECT CASE WHEN false THEN set_config('${SETTING}', 'n', false) END`,
  `SELECT false AND set_config('${SETTING}', 'n', false) = 'n'`,
  `WITH x AS (SELECT set_config('${SETTING}', 'n', false)) SELECT 1`,
  `WITH x AS (SELECT set_config('${SETTING}', 'n', false)) SELECT * FROM x`,
  `SELECT set_config('${SETTING}', E'\\x41', false)`,
  `SELECT set_config('${SETTING}', U&'\\0041', false)`,
  `SELECT set_config('${SETTING}', 'A0EEBC99-9C0B-4EF8-BB6D-6BB9BD380A11'::uuid::text, false)`,
  `SELECT set_config('${SETTING}', '007'::int::text, false)`,
  `SELECT set_config('${SETTING}', 'abcdef'::varchar(3), true)`,
  `SELECT set_config('${SETTING}', 'a'\n'b', false)`,
  `SELECT set_config(is_local => false, new_value => 'n', setting_name => '${SETTING}')`,
  `EXPLAIN SELECT set_config('${SETTING}', 'n', false)`,
  `SET ${SETTING} = 007`,
  `SET ${SETTING} = -5`,
  `SET ${SETTING} = 1.50`,
  `SET ${SETTING} = ÉTÉ`,
  `DO $$ BEGIN PERFORM set_config('${SETTING}', 'do', false); END $$`,
  'SELECT login($1)',
  "SELECT public.login('zoe')",
  "SELECT * FROM login('zoe')",
  "CALL enter('zoe')",
  `UPDATE pg_settings SET setting = 'u' WHERE name = '${SETTING}'`,
];

function one(random: Random, hidden: boolean): Step {
  const at = random();
  if (at < 0.38) return setStep(random);
  if (at < 0.82) return { sql: pick(random, CONTROL) };
  if (at < 0.92 || !hidden) return { sql: pick(random, PLAIN) };
  const sql = pick(random, HIDDEN);
  return { sql, ...(sql.includes('$1') && { values: ['zoe'] }) };
}

/** Some statements in one text, none of them with values: the server takes no other kind. */
function several(random: Random, hidden: boolean): Step {
  const steps = Array.from({ length: 2 + Math.floor(random() * 3) }, () => one(random, hidden));
  const own = steps.filter(({ values }) => !values);
  return { sql: own.map(({ sql }) => `${sql}\n`).join(pick(random, [';', '; ', ' ;; '])) };
}

/** `single`: one statement a text. `hidden`: also what cannot be read. */
export type Kind = 'single' | 'several' | 'hidden';

/** What an app may send on one connection. */
export function sequence(random: Random, kind: Kind): Step[] {
  const hidden = kind === 'hidden';
  const length = 8 + Math.floor(random() * 10);
  return Array.from({ length }, () =>
    kind !== 'single' && random() < 0.2 ? several(random, hidden) : one(random, hidden),
  );
}
