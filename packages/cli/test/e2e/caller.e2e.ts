import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { installWith, must, workspace } from './support/apps.ts';

// The package as published, in an Express and a Fastify app: each event names
// the line of the app, and no frame of the framework or of pengesa.

const LIST = `import { execSync } from 'node:child_process';

interface Folder {
  name: string;
}

export function list(folder: Folder): string {
  return execSync(\`echo \${folder.name}\`).toString();
}
`;
const START = `
const show = ({ findings }) => {
  for (const { ruleId, at, via } of findings) if (ruleId === 'shell.sink') console.log(JSON.stringify({ at, via }));
};
`;
const visit = (port: string) =>
  `await fetch('http://127.0.0.1:' + ${port} + '/?name=' + encodeURIComponent('x; echo y'));\nprocess.exit(0);\n`;
const EXPRESS = `import express from 'express';
import { pengesa } from 'pengesa/express';
import { list } from './lib/list.ts';
${START}
const app = express();
app.use(pengesa({ mode: 'monitor' }, { log: false, sinks: [{ name: 'test', write: show }] }));
app.get('/', (req, res) => {
  res.send(list({ name: String(req.query.name) }));
});
const server = app.listen(0, '127.0.0.1', async () => {
  ${visit('server.address().port')}});
`;
const FASTIFY = `import Fastify from 'fastify';
import { pengesa } from 'pengesa/fastify';
import { list } from './lib/list.ts';
${START}
const app = Fastify();
await app.register(pengesa({ mode: 'monitor' }, { log: false, sinks: [{ name: 'test', write: show }] }));
app.get('/', async (request) => {
  await new Promise((resolve) => setTimeout(resolve, 1));
  return list({ name: request.query.name });
});
await app.listen({ port: 0, host: '127.0.0.1' });
${visit('app.server.address().port')}`;

const space = workspace();
const app = join(space.dir, 'app');
const lineIn = (text: string, call: string) =>
  text.split('\n').findIndex((line) => line.includes(call)) + 1;
const AT = `lib/list.ts:${lineIn(LIST, 'return execSync')}`;

function seen(args: string[]): unknown[] {
  const output = must('node', args, app);
  return output.split('\n').flatMap((line) => (line.startsWith('{"at') ? [JSON.parse(line)] : []));
}

beforeAll(() => {
  mkdirSync(join(app, 'lib'), { recursive: true });
  writeFileSync(join(app, 'package.json'), '{"name":"caller-app","type":"module"}');
  writeFileSync(join(app, 'lib', 'list.ts'), LIST);
  writeFileSync(join(app, 'express.ts'), EXPRESS);
  writeFileSync(join(app, 'fastify.ts'), FASTIFY);
  installWith(app, space.tarball, { express: '5.3.0', fastify: '5.12.10', tsx: '4' });
});
afterAll(() => space.remove());

// Node takes the types out and leaves each word where it was; tsx writes the file again.
it.each([
  ['Express', 'express.ts', EXPRESS, 'res.send(list('],
  ['Fastify', 'fastify.ts', FASTIFY, 'return list('],
])('names the line in %s, run by Node and by tsx', (_, file, text, call) => {
  const expected = [{ at: AT, via: [`${file}:${lineIn(text, call)}`] }];
  expect(seen([file])).toEqual(expected);
  expect(seen(['--import', 'tsx', file])).toEqual(expected);
});
