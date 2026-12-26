import { once } from 'node:events';
import net from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { candidatesOf } from '../../src/context/candidates.ts';
import { currentContext } from '../../src/context/context.ts';
import { guardJob } from '../../src/index.ts';
import { startApp, type TestApp } from '../support/app.ts';
import { ATTACK, BLOCK, settle, type Users, users } from './support.ts';

// A client chooses how many pieces its body comes in. An application that makes
// a call after each one had the whole of the body read again each time.

let app: TestApp;
let db: Users;
let readings = 0;
/** Called when the application was given a piece. */
let arrived = () => {};

const part = (name: string, value: string) =>
  `--XbX\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;

const nameIn = (text: string) => /name="who"\r\n\r\n(.*)\r\n/.exec(text)?.[1];

beforeAll(async () => {
  app = await startApp(BLOCK, {
    '/': (req, res) => {
      const read = new Set<unknown>();
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
        const context = currentContext();
        if (context) read.add(candidatesOf(context));
        const early = nameIn(chunk.toString());
        if (early) guardJob('early', () => db.attempt(early))();
        arrived();
      });
      req.on('end', () => {
        readings = read.size;
        const late = nameIn(Buffer.concat(chunks).toString());
        if (late && req.url === '/?late') db.attempt(late);
        res.end('ok');
      });
    },
  });
  db = users();
});
afterAll(() => app.server.close());
beforeEach(() => {
  app.events.length = 0;
  db.ran.length = 0;
});

/**
 * Sends each piece as a chunk of its own, once the application has the one
 * before: later versions of Node 26 give those that arrive together as one.
 */
async function send(url: string, pieces: string[]): Promise<void> {
  const socket = net.connect(Number(new URL(app.server.url).port), '127.0.0.1').setNoDelay();
  const closed = once(socket, 'close');
  socket.resume();
  socket.write(
    `POST ${url} HTTP/1.1\r\nhost: x\r\ntransfer-encoding: chunked\r\nconnection: close\r\ncontent-type: multipart/form-data; boundary=XbX\r\n\r\n`,
  );
  for (const piece of pieces) {
    const given = new Promise<void>((resolve) => {
      arrived = resolve;
    });
    socket.write(`${piece.length.toString(16)}\r\n${piece}\r\n`);
    await Promise.race([given, closed]);
  }
  socket.write('0\r\n\r\n');
  await closed;
  await settle();
}

const padding = (count: number) => Array.from({ length: count }, (_, i) => part(`f${i}`, `v${i}`));

it('does not read a body again for each of thousands of pieces', async () => {
  await send('/', padding(3_000));
  expect(readings).toBeGreaterThan(0);
  expect(readings).toBeLessThan(1_500);
  expect(app.errors).toEqual([]);
});

it('reads a body that comes in few pieces after each one', async () => {
  await send('/', [...padding(10), part('who', ATTACK)]);
  expect(readings).toBe(11);
  expect(db.ran).toEqual([]);
  expect(app.events[0]?.findings[0]?.ruleId).toBe('sqli.sink');
});

it('says so when a call is made before the last pieces were read, also from a job', async () => {
  await send('/', [...padding(3_000), part('who', ATTACK)]);
  expect(app.events.map((event) => event.findings[0]?.ruleId)).toContain('input.untracked');
  expect(app.events[0]?.findings[0]?.reason).toContain('more pieces');
});

it('compares a call made after the last piece with all of it', async () => {
  await send('/?late', [...padding(900), part('x', 'y'.repeat(9)), part('who', ATTACK)]);
  expect(app.events.map((event) => event.findings[0]?.ruleId)).toContain('sqli.sink');
});
