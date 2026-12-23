// Run in a child process, once per way to set pengesa up: a small app with a
// hole behind every route, for the attacks of `docs/first-attacks.md`. Listens
// on loopback, and connects to nothing but itself.
import { exec, execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { type AddressInfo, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PengesaConfig, SecurityEvent } from '@pengesa/core';
import Database from 'better-sqlite3';
import express, { type Request, type Response } from 'express';
import { MongoClient } from 'mongodb';
import { pengesa, pengesaErrors } from '../../src/index.ts';
import { openDoors } from './doors.ts';

// The metadata address answers on a machine in a cloud, such as the ones of the
// CI. Put in place before pengesa, which still sees every connection.
const { connect } = Socket.prototype;
Socket.prototype.connect = function (this: Socket, ...args: unknown[]) {
  if (JSON.stringify(args).includes('"169.254.')) return this.destroy(new Error('no route'));
  return Reflect.apply(connect, this, args);
} as typeof connect;

const events: SecurityEvent[] = [];
const config = JSON.parse(process.argv[2] as string) as PengesaConfig;
const guard = pengesa(config, {
  log: false,
  status: false,
  sinks: [{ name: 'test', write: (event) => void events.push(event) }],
});

const db = new Database(':memory:');
db.exec(`CREATE TABLE users (id INTEGER, name TEXT, password TEXT);
  INSERT INTO users VALUES (1, 'ann', 'ann-secret'), (2, 'bob', 'bob-secret');
  CREATE TABLE invoices (id INTEGER, owner TEXT, total INTEGER);
  INSERT INTO invoices VALUES (1, 'ann', 10), (2, 'bob', 20)`);
const mongo = new MongoClient('mongodb://127.0.0.1:1', { serverSelectionTimeoutMS: 30 });
const folder = mkdtempSync(join(tmpdir(), 'pengesa-first-'));
writeFileSync(join(folder, 'a.txt'), 'hello from a file');
writeFileSync(join(folder, '.env'), 'SECRET=in-dotenv');
mkdirSync(join(folder, 'in'));
writeFileSync(`${folder}.txt`, 'outside the folder');

const inner = createServer((_req, res) => res.end('inner-service')).listen(0, '127.0.0.1');

const one = (value: unknown) => String(value ?? '');
const run = (command: string) =>
  new Promise<string>((done) => exec(command, (_e, out, err) => done(out + err)));

async function download(url: string): Promise<string> {
  try {
    const answer = await fetch(url, { signal: AbortSignal.timeout(300) });
    return await answer.text();
  } catch (error) {
    if ((error as { cause?: { code?: string } }).cause?.code === 'PENGESA_BLOCKED') throw error;
    return `tried ${url}`;
  }
}

function merge(into: Record<string, unknown>, from: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(from)) {
    const isDeep = value !== null && typeof value === 'object';
    if (isDeep) {
      into[key] ??= {};
      merge(into[key] as Record<string, unknown>, value as Record<string, unknown>);
    } else into[key] = value;
  }
}

const list = (sql: string) => db.prepare(sql).all();
const app = express();
app.set('query parser', 'extended');
app.use(guard, express.json(), express.urlencoded({ extended: true }));
const route = (path: string, answer: (req: Request, res: Response) => unknown) =>
  app.all(path, async (req, res) => {
    const body = await answer(req, res);
    if (!res.headersSent) res.send(body);
  });

route('/', () => 'home');
route('/user', ({ query }) =>
  db.prepare(`SELECT id, name FROM users WHERE id = ${query.id}`).all(),
);
route('/search', ({ query }) =>
  db.prepare(`SELECT id, name FROM users WHERE name LIKE '%${query.q}%'`).all(),
);
route('/login', ({ body }) => {
  const { name, password } = body ?? {};
  const sql = `SELECT name FROM users WHERE name = '${name}' AND password = '${password}'`;
  return db.prepare(sql).get() ? 'welcome' : 'wrong password';
});
route('/mongo', async ({ query, body }) => {
  const filter = { name: 'ann', password: query.password ?? body?.password };
  try {
    await mongo.db('shop').collection('users').findOne(filter);
  } catch (error) {
    if ((error as { code?: string }).code === 'PENGESA_BLOCKED') throw error;
  }
  return `asked for ${JSON.stringify(filter)}`;
});
route('/invoices/:id', ({ params }) =>
  db.prepare('SELECT * FROM invoices WHERE id = ?').get(one(params.id)),
);
route('/file', ({ query }) => readFile(join(folder, one(query.name)), 'utf8'));
route('/ping', ({ query }) => run(`echo ping ${query.host}`));
route('/fetch', ({ query }) => download(one(query.url)));
route('/calc', ({ query }) => String(new Function(`return ${query.sum}`)()));
route('/hello', ({ query }) => `<h1>Hello ${query.name}</h1>`);
route('/go', ({ query }, res) => res.redirect(one(query.to)));
route('/profile', ({ body }) => {
  merge({}, body ?? {});
  const admin = ({} as { admin?: unknown }).admin;
  delete (Object.prototype as { admin?: unknown }).admin;
  return admin ? 'everybody is admin' : 'saved';
});
route('/users/:id', ({ params }) => list(`SELECT id, name FROM users WHERE id = ${params.id}`));
route('/me', ({ headers }) =>
  list(`SELECT id, name FROM users WHERE id = ${one(headers.cookie).replace('id=', '')}`),
);
route('/agent', ({ headers }) =>
  list(`SELECT name FROM users WHERE name = '${headers['user-agent']}'`),
);
route('/sorted', ({ query }) => list(`SELECT name FROM users ORDER BY ${query.by}`));
route('/people', async ({ body }) => {
  try {
    await mongo.db('shop').collection('users').findOne(body);
  } catch (error) {
    if ((error as { code?: string }).code === 'PENGESA_BLOCKED') throw error;
  }
  return `asked for ${JSON.stringify(body)}`;
});
route('/open', ({ query }) => readFile(one(query.path), 'utf8'));
route('/save', async ({ body }) => {
  await writeFile(join(folder, 'in', one(body?.name)), one(body?.text));
  return 'saved';
});
route(
  '/list',
  ({ query }) =>
    new Promise((done) => execFile('tar', [one(query.file)], (_e, out) => done(out || 'nothing'))),
);
route('/status', ({ query }) => download(`http://${query.host}/`));
// biome-ignore lint/security/noGlobalEval: the hole of this route
route('/eval', ({ query }) => String(eval(one(query.sum))));
route('/account', ({ body }) => {
  const account = { role: 'user', ...body };
  return `is ${account.role}`;
});
openDoors(app, db);
app.use(pengesaErrors());
app.use((_error: unknown, _req: Request, res: Response, _next: unknown) => {
  if (!res.headersSent) res.status(500).send('error');
});

const portOf = (of: { address(): unknown }) => (of.address() as AddressInfo).port;
const server = app.listen(0, '127.0.0.1', () =>
  process.send?.({ port: portOf(server), inner: portOf(inner) }),
);
process.on('message', () => process.send?.({ events: events.splice(0) }));
process.on('disconnect', () => {
  for (const path of [folder, `${folder}.txt`]) rmSync(path, { recursive: true, force: true });
  process.exit();
});
