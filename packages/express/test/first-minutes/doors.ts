import { exec } from 'node:child_process';
import type { Database } from 'better-sqlite3';
import type { Express, Request } from 'express';

const one = (value: unknown) => String(value ?? '');

/** An LDAP server in one line: does `text` hold a filter with a star of its own? */
const directory = (filter: string) => (/\(uid=\*\)/.test(filter) ? 'ann, bob' : 'nobody');

/** The holes of `next.ts`: what an app does with a header, a cookie, a name or a pattern it was sent. */
export function openDoors(app: Express, db: Database): void {
  const say = (path: string, answer: (req: Request) => unknown) =>
    app.all(path, async (req, res) => {
      const body = await answer(req);
      if (!res.headersSent) res.send(body);
    });
  db.exec("CREATE TABLE people (name TEXT, role TEXT); INSERT INTO people VALUES ('ann', 'user')");
  say('/top', ({ query }) => db.prepare(`SELECT name FROM users LIMIT ${query.limit}`).all());
  say('/some', ({ query }) =>
    db.prepare(`SELECT name FROM users WHERE id IN (${query.ids})`).all(),
  );
  say('/table', ({ query }) => db.prepare(`SELECT * FROM ${query.name}`).all());
  say('/order', ({ query }) => db.prepare(`SELECT name FROM users ORDER BY id ${query.dir}`).all());
  say('/register', ({ body }) => {
    db.exec(`INSERT INTO people VALUES ('${body.name}', 'user')`);
    return db.prepare('SELECT role FROM people').all();
  });
  say('/visit', ({ headers }) =>
    db.prepare(`SELECT name FROM users WHERE name = '${headers['x-forwarded-for']}'`).all(),
  );
  say('/directory', ({ query }) => directory(`(&(objectClass=person)(uid=${query.name}))`));
  say('/match', ({ query }) => {
    const pattern = new RegExp(one(query.re));
    const started = performance.now();
    pattern.test(`${'a'.repeat(26)}!`);
    return performance.now() - started > 100 ? 'the server stood still' : 'ok';
  });
  say('/panel', ({ headers }) => (/role=admin/.test(one(headers.cookie)) ? 'the panel' : 'no'));
  say('/token', ({ headers }) => {
    const [, claims = 'e30'] = one(headers.authorization).split('.');
    return `hello ${JSON.parse(Buffer.from(claims, 'base64url').toString()).user}`;
  });
  say('/forgot', ({ headers }) => `we sent http://${headers.host}/reset?token=1234`);
  say('/pay', ({ body }) => `you pay ${Number(body.quantity) * 10}`);
  say('/transfer', () => 'money sent');
  say('/mail', ({ query }) => `To: ${query.to}\r\nSubject: hello`);
  say(
    '/size',
    ({ query }) => new Promise((done) => exec(`printf %${query.n}d 7`, (_e, o) => done(o))),
  );
}
