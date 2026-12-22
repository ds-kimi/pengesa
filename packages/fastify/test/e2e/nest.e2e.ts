import { type ChildProcess, spawn } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installWith, must, workspace } from '../../../cli/test/e2e/support/apps.ts';

// The NestJS example on `@nestjs/platform-fastify`, with the filter of the
// Fastify guide, installed with the packed package and started in block mode.

const example = join(import.meta.dirname, '..', '..', '..', '..', 'examples', 'nest');
const PORT = 45_000 + Math.floor(Math.random() * 1000);
const ATTACK = "x' OR '1'='1";
const space = workspace();
const app = join(space.dir, 'nest');
const url = `http://127.0.0.1:${PORT}/users`;
let server: ChildProcess | undefined;
let output = '';

const FILTER = `import { type ArgumentsHost, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { isBlockedError } from 'pengesa/fastify';
@Catch()
export class PengesaFilter extends BaseExceptionFilter {
  override catch(error: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse();
    if (isBlockedError(error) && reply.raw.writableEnded) return;
    super.catch(error, host);
  }
}
`;

const MAIN = `import 'reflect-metadata';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { pengesa } from 'pengesa/fastify';
import { AppModule } from './app.module.js';
import { PengesaFilter } from './pengesa.filter.js';
const plugin = pengesa({ mode: 'block', rules: { 'sqli.sink': 'block' } });
const app: any = await NestFactory.create(AppModule, new FastifyAdapter({ logger: { level: 'warn' } }) as any, { logger: ['error', 'warn'] });
await app.register(plugin);
app.useGlobalFilters(new PengesaFilter(app.get(HttpAdapterHost).httpAdapter));
await app.listen(Number(process.env.PORT), '127.0.0.1');
`;

function onFastify(): void {
  const from = (file: string) => join(app, 'src', file);
  writeFileSync(from('pengesa.filter.ts'), FILTER);
  writeFileSync(from('main.ts'), MAIN);
  const users = readFileSync(from('users.controller.ts'), 'utf8');
  writeFileSync(from('users.controller.ts'), users.replace('pengesa/express', 'pengesa/fastify'));
}

async function waitForApp(): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const up = await fetch(`${url}?name=ann`).catch(() => undefined);
    if (up?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`timed out; app said:\n${output}`);
}

beforeAll(async () => {
  cpSync(example, app, { recursive: true, filter: (from) => !/node_modules|dist/.test(from) });
  onFastify();
  const manifest = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8'));
  const version = manifest.dependencies['@nestjs/core'];
  installWith(app, space.tarball, { '@nestjs/platform-fastify': version });
  must('npx', ['tsc', '-p', '.'], app);
  server = spawn('node', ['dist/main.js'], {
    cwd: app,
    env: { ...process.env, PORT: String(PORT) },
  });
  for (const stream of [server.stdout, server.stderr])
    stream?.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
  await waitForApp();
});

afterAll(() => {
  server?.kill('SIGKILL');
  space.remove();
});

const post = (name: string) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });

describe('NestJS on the Fastify adapter', () => {
  it('serves benign input', async () => {
    expect(await (await fetch(`${url}?name=ann`)).json()).toEqual([{ name: 'ann' }]);
    expect(await (await post('bob')).json()).toEqual([{ name: 'bob' }]);
  });

  it('blocks an injection in the query string and in the body', async () => {
    expect((await fetch(`${url}?name=${encodeURIComponent(ATTACK)}`)).status).toBe(403);
    expect((await post(ATTACK)).status).toBe(403);
  });

  it('reports the blocks and does not log them as crashes', () => {
    expect(output.match(/"type":"block"/g)).toHaveLength(2);
    expect(output).not.toMatch(/ExceptionsHandler|Internal server error/);
  });
});
