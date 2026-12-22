import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import express, { type Express, type Request } from 'express';
import { type Middleware, pengesaErrors } from '../../src/index.ts';

const leaves = (value: unknown): string[] =>
  value !== null && typeof value === 'object'
    ? Object.values(value).flatMap(leaves)
    : value === undefined
      ? []
      : [String(value)];

const sql = (text: string) => `'${text.replaceAll("'", "''")}'`;
const shell = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;
const run = (file: string, args: string[]) =>
  new Promise<void>((done) => execFile(file, args, () => done()));

/** What an app does with what it was sent, done right: bound, escaped, or passed as one argument. */
async function use(db: Database.Database, req: Request): Promise<void> {
  const values = [...leaves(req.query), ...leaves(req.body)];
  const insert = db.prepare('INSERT INTO notes VALUES (?)');
  for (const value of values) insert.run(value);
  for (const value of values.slice(0, 50))
    db.prepare(`SELECT * FROM notes WHERE text = ${sql(value)}`).all();
  for (const value of values.slice(0, 3)) {
    existsSync(join(tmpdir(), encodeURIComponent(value).replaceAll('.', '_').slice(0, 50)));
    if (process.platform === 'win32') continue;
    await run('/bin/echo', [`text ${value}`]);
    await run('/bin/sh', ['-c', `echo ${shell(value)}`]);
  }
}

export function ordinaryApp(guard: Middleware): Express {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE notes (text TEXT)');
  const app = express();
  app.use(guard, express.json({ limit: '20mb' }), express.urlencoded({ extended: true }));
  app.use(express.text({ type: 'multipart/form-data' }));
  app.all(/.*/, async (req, res) => {
    await use(db, req);
    res.send('ok');
  });
  app.use(pengesaErrors());
  return app;
}
