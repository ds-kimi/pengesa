import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cli, json, project } from '../support/project.ts';

interface Change {
  id: string;
  what: string[];
}

const server = (routes: string) => `import express from 'express';
import { Pool } from 'pg';
const db = new Pool();
const app = express();
${routes}
`;

/** What `forge map --changed` lists after `before` was locked and became `after`; and once it is answered. */
async function changed(
  before: Record<string, string>,
  after: Record<string, string>,
): Promise<{ changes: Change[]; answered: Change[] }> {
  const files = (all: Record<string, string>) =>
    Object.entries(all).map(([name, routes]): [string, string] => [name, server(routes)]);
  const root = project({
    'package.json': json({ name: 'shop', dependencies: { express: '5', pg: '8' } }),
    ...Object.fromEntries(files(before)),
  });
  const list = async () => {
    const { stdout } = await cli(root, 'forge', 'map', '--changed', '--json');
    return (JSON.parse(stdout) as { changes: Change[] }).changes;
  };
  await cli(root, 'forge', 'map', '--lock');
  for (const [name, text] of files(after)) writeFileSync(join(root, name), text);
  const changes = await list();
  for (const { id } of changes) await cli(root, 'forge', 'map', '--none', id, '--reason', 'known');
  return { changes, answered: await list() };
}

const WIPE = "db.query('DELETE FROM users');";
const admin = `app.post('/admin', isAdmin, (q, r) => { ${WIPE} });\n`;
/** Routes that make a query of their own, and `more` in those numbered from `from` on. */
const routes = (count: number, more = '', from = 0) =>
  Array.from(
    { length: count },
    (_, i) =>
      `app.get('/r${i}', (q, r) => { db.query('SELECT ${i}'); ${i >= from ? more : ''} });\n`,
  ).join('');

describe('a call of one way in that many others now make', () => {
  it('is asked about, once', async () => {
    const { changes, answered } = await changed(
      { 'a.js': admin + routes(12) },
      { 'a.js': admin + routes(12, WIPE) },
    );
    expect(changes).toMatchObject([
      {
        id: 'shared code',
        what: ['new call: sql db.query', 'now also in: GET /r0, GET /r1, GET /r10 and 9 more'],
      },
    ]);
    expect(answered).toEqual([]);
  });

  it('is not when each of them made it before', async () => {
    // Seven make it, and the new one is asked about itself.
    const { changes, answered } = await changed(
      { 'a.js': routes(7, WIPE) },
      { 'a.js': routes(8, WIPE) },
    );
    expect(changes).toMatchObject([{ id: 'GET /r7' }]);
    expect(answered).toEqual([]);
  });
});

describe('two apps of one repository with a route of one name', () => {
  const login = (check: string) => `app.post('/login', ${check}(q, r) => db.query('SELECT 1'));`;
  const both = { 'a.js': login('isAdmin, '), 'b.js': login('isAdmin, ') };

  it('says when one of them loses its check and the other keeps it', async () => {
    const { changes, answered } = await changed(both, { 'b.js': login('') });
    expect(changes).toMatchObject([{ id: 'POST /login', what: ['check gone: isAdmin'] }]);
    expect(answered).toEqual([]);
  });

  it('says nothing when one of them goes, or gets a check', async () => {
    expect((await changed(both, { 'b.js': '' })).changes).toEqual([]);
    const { changes } = await changed({ ...both, 'b.js': login('') }, both);
    expect(changes).toEqual([]);
  });
});
