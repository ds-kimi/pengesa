import { createRequire } from 'node:module';
import { createClient } from '@libsql/client';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { currentContext, guard, guardJob, untrusted } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { ATTACK, BLOCK } from './support.ts';

// Round 7: the round-6 fix at the size of a real table. Marks used to be
// capped per job, so a digest over a few hundred users stopped checking
// before it reached the attacker's row, who signs up last.

const db = guard(new Database(':memory:'));
db.exec(`
  CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, digest INTEGER);
  CREATE TABLE events (actor TEXT, secret TEXT);
  INSERT INTO events VALUES ('ann', 'ann-1'), ('bob', 'bob-1');
`);

type User = { id: number; name: string; email: string };
const read = () => db.prepare('SELECT id, name, email FROM users WHERE digest = 1').all() as User[];
const eventsOf = (name: string) =>
  db.prepare(`SELECT * FROM events WHERE actor = '${name}'`).all() as unknown[];

/** `count` ordinary users, with the attacker at position `at`. */
function seed(count: number, at: number) {
  db.exec('DELETE FROM users');
  const insert = db.prepare('INSERT INTO users (name, email, digest) VALUES (?, ?, 1)');
  db.transaction(() => {
    for (let i = 0; i < count; i++)
      insert.run(i === at ? ATTACK : `user ${i}`, i === at ? 'attacker@x.test' : `u${i}@x.test`);
  })();
}

const outcome = (job: () => unknown) => {
  try {
    job();
    return 'ran';
  } catch (error) {
    return (error as { code?: string }).code;
  }
};

let app: TestApp;
beforeAll(async () => {
  app = await startApp(BLOCK, {});
});
afterAll(async () => {
  await app.server.close();
});
beforeEach(() => {
  app.events.length = 0;
});

describe('round 7: marked values at table size', () => {
  it('prod-x-110 a digest over 400 users marked at once blocks the attacker who signed up last', () => {
    seed(400, 399);
    const job = guardJob('weekly-digest', () => {
      for (const r of untrusted(read())) eventsOf(r.name);
    });
    expect(outcome(job)).toBe('PENGESA_BLOCKED');
    const blocked = app.events.find((e) => e.type === 'block');
    expect(blocked?.findings[0]).toMatchObject({ ruleId: 'sqli.sink', key: '399.name' });
  });

  it.each([0, 999, 1_999])(
    'prod-x-111 marking row by row over 2,000 users blocks the attacker at row %i',
    (at) => {
      seed(2_000, at);
      const job = guardJob('weekly-digest', () => {
        for (const r of read()) eventsOf(untrusted(r).name);
      });
      expect(outcome(job)).toBe('PENGESA_BLOCKED');
      expect(app.events.map((e) => e.findings[0]?.ruleId)).toEqual(['sqli.sink']);
    },
  );

  it('prod-x-112 a pg result is read as its rows: 600 rows, metadata left out', () => {
    class Result {
      command = 'SELECT';
      fields = [{ name: 'name', dataTypeID: 25 }];
      rows = Array.from({ length: 600 }, (_, i) => ({ name: i === 599 ? ATTACK : `user ${i}` }));
      _types = { builtins: { TEXT: 25, BOOL: 16 } };
    }
    let marked: string[] = [];
    const job = guardJob('pg-digest', () => {
      const result = untrusted(new Result());
      marked = [...(currentContext()?.stored?.values() ?? [])].map((v) => v.value);
      for (const r of result.rows) eventsOf(r.name);
    });
    expect(outcome(job)).toBe('PENGESA_BLOCKED');
    expect(marked).toContain(ATTACK);
    for (const meta of ['SELECT', 'dataTypeID', 'builtins', 'TEXT', '25', '16'])
      expect(marked).not.toContain(meta);
  });

  it('prod-x-113 one call with 5,000 values keeps the last 1,000 and is reported once', () => {
    const many = Array.from({ length: 5_000 }, (_, i) => `value ${i}`);
    let kept: string[] = [];
    guardJob('bulk', () => {
      untrusted(many);
      kept = [...(currentContext()?.stored?.values() ?? [])].map((v) => v.value);
      for (let i = 0; i < 3; i++) eventsOf('ann');
    })();
    expect(kept).toHaveLength(1_000);
    expect(kept.at(-1)).toBe('value 4999');
    expect(app.events.map((e) => e.findings[0]?.ruleId)).toEqual(['input.untracked']);
  });
});

describe('what a driver returns, given whole', () => {
  const marks = (value: unknown) => {
    let marked: string[] = [];
    guardJob('rows', () => {
      untrusted(value);
      marked = [...(currentContext()?.stored?.values() ?? [])].map((v) => v.value);
    })();
    return marked;
  };

  it('reads the rows of `mysql`, which are of a class of its own', () => {
    // What `query` gives its callback: the driver makes one of these for each row.
    const Row = createRequire(import.meta.url)('mysql/lib/protocol/packets/RowDataPacket');
    expect(marks([Object.assign(new Row(), { name: ATTACK })])).toEqual(['name', ATTACK]);
  });

  it('reads the rows of a libSQL result', async () => {
    const client = createClient({ url: ':memory:' });
    expect(marks(await client.execute(`SELECT 'ann' AS name`))).toEqual(['name', 'ann']);
    client.close();
  });

  it('says once that it read nothing in an entity', () => {
    class User {
      name = ATTACK;
    }
    app.errors.length = 0;
    expect([marks([]), marks(new Date()), marks({})]).toEqual([[], [], []]);
    expect(app.errors).toEqual([]);
    expect([marks([new User()]), marks(new User())]).toEqual([[], []]);
    expect(app.errors.map(String)).toEqual([expect.stringContaining('an instance of User')]);
  });
});

describe('marked values that stay quiet', () => {
  it('a mysql2 [rows, fields] pair is read as its rows', () => {
    class ColumnDefinition {
      characterSet = 255;
      name = 'name';
    }
    let marked: string[] = [];
    guardJob('mysql-digest', () => {
      untrusted([[{ name: 'ann' }], [new ColumnDefinition()]]);
      marked = [...(currentContext()?.stored?.values() ?? [])].map((v) => v.value);
    })();
    expect(marked).toEqual(['name', 'ann']);
  });

  it('2,000 awkward names marked row by row and escaped pass', () => {
    db.exec('DELETE FROM users');
    const insert = db.prepare('INSERT INTO users (name, email, digest) VALUES (?, ?, 1)');
    for (let i = 0; i < 2_000; i++) insert.run(`O'Brien ${i} -- or 1=1`, `o${i}@x.test`);
    const job = guardJob('weekly-digest', () => {
      for (const r of read()) eventsOf(untrusted(r).name.replaceAll("'", "''"));
    });
    expect(outcome(job)).toBe('ran');
    expect(app.events).toEqual([]);
  });
});

it('looks again at a query that ran before its value was marked', () => {
  const twice = guardJob('late-mark', () => {
    eventsOf(ATTACK);
    untrusted({ name: ATTACK });
    return eventsOf(ATTACK);
  });
  expect(outcome(twice)).toBe('PENGESA_BLOCKED');
});
