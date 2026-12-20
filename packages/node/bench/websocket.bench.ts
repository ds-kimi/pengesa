import type { IncomingMessage } from 'node:http';
import { PassThrough } from 'node:stream';
import { describe, expect, test } from 'vitest';
import { tapWebSocket } from '../src/context/capture/websocket/tap.ts';
import { install } from '../src/index.ts';
import { createContext } from '../src/internal.ts';

// What reading WebSocket frames costs each read of a socket, over the same
// read on a socket that is not tapped. Paid on every message of every
// socket, whether or not the handler reaches a sink. The numbers quoted in
// docs/benchmarks.md come from this file.

install({ mode: 'block' }, { sinks: [], log: false, status: false, hooks: { dispatch: false } });

const handshake = {
  method: 'GET',
  url: '/live?room=42',
  headers: { host: 'chat.test', upgrade: 'websocket', 'sec-websocket-version': '13' },
  rawHeaders: [],
  socket: { remoteAddress: '203.0.113.7', localAddress: '10.0.0.2', localPort: 3000 },
} as unknown as IncomingMessage;

/** A masked client text frame holding `text`. */
function frame(text: string): Buffer {
  const payload = Buffer.from(text);
  const mask = Buffer.from([0x5a, 0x13, 0xc7, 0x01]);
  const length = payload.length;
  const head =
    length < 126
      ? Buffer.from([0x81, 0x80 | length])
      : Buffer.from([0x81, 0x80 | 126, length >> 8, length & 0xff]);
  return Buffer.concat([head, mask, payload.map((byte, i) => byte ^ (mask[i & 3] as number))]);
}

function socket(tapped: boolean): PassThrough {
  const stream = new PassThrough();
  stream.on('data', () => {});
  if (tapped) tapWebSocket(stream, createContext(handshake), 1024 * 1024);
  return stream;
}

const RUNNER = process.env.CI ? 3 : 1;
// A chat message: paid once per message, with no sink reached.
const SMALL_BUDGET_MS = 0.005 * RUNNER;
// A 16 kB message, the size of a pasted document.
const LARGE_BUDGET_MS = 0.05 * RUNNER;

describe('WebSocket frames', () => {
  test('a tapped socket reads each message for little more', async ({ bench }) => {
    const small = frame(JSON.stringify({ type: 'message', room: 42, text: 'see you at 6?' }));
    const large = frame(JSON.stringify({ type: 'doc', text: 'lorem ipsum '.repeat(1365) }));
    const [plain, tapped] = [socket(false), socket(true)];
    const result = await bench.compare(
      bench('small, plain', () => plain.emit('data', small)),
      bench('small, tapped', () => tapped.emit('data', small)),
      bench('16 kB, plain', () => plain.emit('data', large)),
      bench('16 kB, tapped', () => tapped.emit('data', large)),
    );
    const mean = (name: string) => result.get(name).latency.mean;
    expect(mean('small, tapped') - mean('small, plain')).toBeLessThan(SMALL_BUDGET_MS);
    expect(mean('16 kB, tapped') - mean('16 kB, plain')).toBeLessThan(LARGE_BUDGET_MS);
  });
});
