import { createServer, type Server, type Socket } from 'node:net';
import type { FakeRedis } from './fake-redis.ts';

// The Redis wire protocol, enough for real ioredis and node-redis clients to
// talk to `FakeRedis`: arrays of bulk strings in, typed replies out. A client
// that says `HELLO 3` gets RESP3, where only the null reply is spelled
// differently among the types used here.

const HELLO_REPLY = '%3\r\n+server\r\n+redis\r\n+version\r\n+7.4.0\r\n+proto\r\n';

function encode(reply: unknown, resp3 = false): string {
  if (reply === null) return resp3 ? '_\r\n' : '$-1\r\n';
  if (reply instanceof Error) return `-${reply.message}\r\n`;
  if (typeof reply === 'number') return `:${Math.trunc(reply)}\r\n`;
  if (Array.isArray(reply))
    return `*${reply.length}\r\n${reply.map((r) => encode(r, resp3)).join('')}`;
  if (reply === 'OK' || reply === 'PONG') return `+${reply}\r\n`;
  const text = String(reply);
  return `$${Buffer.byteLength(text)}\r\n${text}\r\n`;
}

/** Splits complete commands off the front of `buffer`; returns them and the rest. */
function parse(buffer: string): { commands: string[][]; rest: string } {
  const commands: string[][] = [];
  let at = 0;
  for (;;) {
    const head = /^\*(\d+)\r\n/.exec(buffer.slice(at));
    if (!head) break;
    let cursor = at + head[0].length;
    const args: string[] = [];
    for (let i = 0; i < Number(head[1]); i++) {
      const size = /^\$(\d+)\r\n/.exec(buffer.slice(cursor));
      if (!size) return { commands, rest: buffer.slice(at) };
      const start = cursor + size[0].length;
      if (buffer.length < start + Number(size[1]) + 2) return { commands, rest: buffer.slice(at) };
      args.push(buffer.slice(start, start + Number(size[1])));
      cursor = start + Number(size[1]) + 2;
    }
    commands.push(args);
    at = cursor;
  }
  return { commands, rest: buffer.slice(at) };
}

/** Serves `redis` on a free local port. */
export async function serveResp(
  redis: FakeRedis,
): Promise<{ url: string; close(): Promise<void> }> {
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    let pending = '';
    let resp3 = false;
    const answer = (command: string[]) => {
      if (command[0]?.toUpperCase() !== 'HELLO') return encode(redis.exec(command), resp3);
      resp3 = command[1] === '3';
      return `${HELLO_REPLY}:${resp3 ? 3 : 2}\r\n`;
    };
    socket.on('data', (chunk) => {
      const { commands, rest } = parse(pending + chunk.toString('utf8'));
      pending = rest;
      socket.write(commands.map(answer).join(''));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  return {
    url: `redis://127.0.0.1:${port}`,
    close: () => {
      for (const socket of sockets) socket.destroy();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
