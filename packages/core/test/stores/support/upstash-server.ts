import { createServer } from 'node:http';
import type { FakeRedis } from './fake-redis.ts';

/**
 * Upstash's REST pipeline endpoint over `FakeRedis`: `POST /pipeline` with a
 * bearer token and a JSON list of commands, answered with `{ result }` or
 * `{ error }` per command, as Upstash documents it.
 */
export async function serveUpstash(
  redis: FakeRedis,
  token: string,
): Promise<{ url: string; requests: number; close(): Promise<void> }> {
  const state = { requests: 0 };
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    state.requests++;
    if (req.headers.authorization !== `Bearer ${token}`) {
      res.writeHead(401).end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }
    const replies = (JSON.parse(body) as unknown[][]).map((command) => {
      const reply = redis.exec(command.map(String));
      return reply instanceof Error ? { error: reply.message } : { result: reply };
    });
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(replies));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${port}`,
    get requests() {
      return state.requests;
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}
