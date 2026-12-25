import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postgresAvailable, startPostgres } from '../../../../tests/support/postgres.ts';
import { fail, newState, readSetting, run, type SettingState } from '../../src/index.ts';
import { type Kind, randomFrom, SETTING, type Step, sequence } from './sequences.ts';

const SEED = `
  CREATE TABLE one (id int); INSERT INTO one VALUES (1);
  CREATE FUNCTION login(who text) RETURNS text LANGUAGE sql AS
    $$ SELECT set_config('${SETTING}', who, false) $$;
  CREATE PROCEDURE enter(who text) LANGUAGE plpgsql AS
    $$ BEGIN PERFORM set_config('${SETTING}', who, false); END $$;
`;
const SEQUENCES = 600;
const READ = `SELECT nullif(current_setting('${SETTING}', true), '') AS held`;

interface Tally {
  wrong: string[];
  known: number;
  unknown: number;
}

let stop = () => {};
let url = '';

async function send(client: pg.Client, { sql, values }: Step): Promise<boolean> {
  try {
    await (values ? client.query(sql, values as unknown[]) : client.query(sql));
    return true;
  } catch {
    return false;
  }
}

async function heldBy(client: pg.Client): Promise<string | null | undefined> {
  try {
    return (await client.query(READ)).rows[0].held;
  } catch {
    // The transaction is aborted: nothing can be asked, nor read from a table.
    return undefined;
  }
}

async function play(client: pg.Client, steps: Step[], tally: Tally): Promise<void> {
  let state: SettingState = newState(null);
  const sent: string[] = [];
  for (const step of steps) {
    const { sql, values } = step;
    const statements = readSetting({ sql, values, setting: SETTING, backslashEscapes: false });
    const taken = await send(client, step);
    state = taken ? run(state, statements).after : fail(state, statements);
    sent.push(`${sql} ${values ? JSON.stringify(values) : ''}${taken ? '' : '  -- refused'}`);
    const real = await heldBy(client);
    if (real === undefined) continue;
    if (state.now !== null && typeof state.now !== 'string') tally.unknown++;
    else if (state.now === real && !state.tx?.failed) tally.known++;
    else {
      tally.wrong.push(`${sent.join('\n')}\n=> ${real}, not ${state.now}`);
      return;
    }
  }
}

async function compare(seed: number, kind: Kind): Promise<Tally> {
  const tally: Tally = { wrong: [], known: 0, unknown: 0 };
  const random = randomFrom(seed);
  // One connection a seed, made like new each time: a port is not free again for a while.
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  for (let i = 0; i < SEQUENCES / 4; i++) {
    await client.query('ROLLBACK');
    await client.query('DISCARD ALL');
    await play(client, sequence(random, kind), tally);
  }
  await client.end();
  return tally;
}

describe.skipIf(!postgresAvailable())('what the app told the connection, against Postgres', () => {
  beforeAll(async () => {
    const db = await startPostgres(SEED);
    ({ url, stop } = db);
  });
  afterAll(() => stop());

  // How much it has to know: what one plain statement at a time does, but for a RESET ALL
  // that Postgres skips. A text of several
  // that is refused may have ended a transaction, so nothing is known after it.
  it.each([
    ['single', 0.999],
    ['several', 0.7],
    ['hidden', 0.4],
  ] as const)('is never wrong: %s', async (kind, least) => {
    const all = await Promise.all([1, 2, 3, 4].map((seed) => compare(seed, kind)));
    const wrong = all.flatMap((one) => one.wrong).sort((a, b) => a.length - b.length);
    expect(wrong[0]).toBeUndefined();
    const known = all.reduce((n, one) => n + one.known, 0);
    const unknown = all.reduce((n, one) => n + one.unknown, 0);
    console.log(`${kind}, ${SEQUENCES} sequences: ${known} values the same, ${unknown} unknown`);
    expect(known / (known + unknown)).toBeGreaterThanOrEqual(least);
  });

  it('knows the value while each statement of one text runs', async () => {
    const probe = `SELECT nullif(current_setting('${SETTING}', true), '') AS held FROM one`;
    const parts = [
      ...[probe, `SELECT set_config('${SETTING}', 'a', true)`, probe, 'COMMIT', probe, 'BEGIN'],
      ...[`SET LOCAL ${SETTING} = 'b'`, probe, 'SAVEPOINT s', `SET ${SETTING} = 'c'`, probe],
      ...['ROLLBACK TO s', probe, 'COMMIT', probe, `SET ${SETTING} = 'd'`, probe],
    ];
    const sql = parts.join(';');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    const results = (await client.query(sql)) as unknown as pg.QueryResult[];
    const statements = readSetting({ sql, values: undefined, setting: SETTING });
    const { during, after } = run(newState(null), statements);
    const at = parts.flatMap((part, i) => (part === probe ? [i] : []));
    expect(at.map((i) => during[i])).toEqual(at.map((i) => results[i]?.rows[0].held));
    expect(after.now).toBe(await heldBy(client));
    await client.end();
  });
});
