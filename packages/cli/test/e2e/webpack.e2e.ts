import { type ChildProcess, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { installWith, must, workspace } from './support/apps.ts';

// A server bundled with webpack, pengesa included. webpack rewrites some
// calls it finds in a package, and the hooks of the drivers were lost that
// way without a word: the app ran, and no query was checked.

const SERVER = `import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { install } from 'pengesa/node';
install({ mode: 'block', rules: { 'sqli.sink': 'block' } });
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann'), ('bob')");
const server = createServer((req, res) => {
  const name = new URL(req.url, 'http://localhost').searchParams.get('name');
  try {
    res.end(JSON.stringify(db.prepare("SELECT name FROM users WHERE name = '" + name + "'").all()));
  } catch {
    res.writeHead(500).end();
  }
});
server.listen(0, '127.0.0.1', () => console.log('port ' + server.address().port));
`;

const space = workspace();
const app = join(space.dir, 'webpack-app');
let server: ChildProcess | undefined;
let url = '';

beforeAll(async () => {
  mkdirSync(app);
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'webpack-app' }));
  writeFileSync(join(app, 'server.mjs'), SERVER);
  installWith(app, space.tarball, { webpack: '5.114.2', 'webpack-cli': '7.3.3' });
  const options = ['--mode', 'production', '--target', 'node', '--entry', './server.mjs'];
  must('npx', ['webpack', ...options], app);
  server = spawn(process.execPath, ['dist/main.js'], { cwd: app });
  url = await new Promise<string>((resolve, reject) => {
    let output = '';
    const read = (chunk: Buffer) => {
      output += chunk;
      const port = /port (\d+)/.exec(output)?.[1];
      if (port) resolve(`http://127.0.0.1:${port}/`);
    };
    server?.stdout?.on('data', read);
    server?.stderr?.on('data', read);
    server?.on('exit', () => reject(new Error(output)));
  });
});

afterAll(() => {
  server?.kill('SIGKILL');
  space.remove();
});

it('checks the queries of a server bundled with webpack', async () => {
  const normal = await fetch(`${url}?name=ann`);
  expect(await normal.json()).toEqual([{ name: 'ann' }]);
  const attack = await fetch(`${url}?name=${encodeURIComponent("' OR '1'='1")}`);
  expect(attack.status).toBe(403);
});
