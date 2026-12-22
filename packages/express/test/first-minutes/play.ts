import { fork } from 'node:child_process';
import { request } from 'node:http';
import { join } from 'node:path';
import type { PengesaConfig, SecurityEvent } from '@pengesa/core';
import type { Attempt } from './attempts.ts';

export interface Outcome {
  status: number;
  body: string;
  events: SecurityEvent[];
}

const TYPES = { form: 'application/x-www-form-urlencoded', json: 'application/json' };

/** A request written by hand: `fetch` would tidy the path up before it left. */
function send(port: number, attempt: Attempt, password?: string): Promise<Omit<Outcome, 'events'>> {
  const { path, method = 'GET', body } = attempt;
  const isText = typeof body === 'string';
  const type = isText && !body.startsWith('{') ? TYPES.form : TYPES.json;
  const sent = password ? { ...(body as object), password } : body;
  const headers = { ...(body !== undefined && { 'content-type': type }), ...attempt.headers };
  return new Promise((done, fail) => {
    const call = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let text = String(res.headers.location ?? '');
      res.on('data', (part) => (text += part));
      res.on('end', () => done({ status: res.statusCode ?? 0, body: text }));
    });
    call.on('error', fail);
    call.end(isText ? body : sent === undefined ? undefined : JSON.stringify(sent));
  });
}

/** Starts the app with `config`, sends every attempt in turn and stops it. */
export async function play(
  config: PengesaConfig,
  attempts: readonly Attempt[],
): Promise<Outcome[]> {
  const child = fork(join(import.meta.dirname, 'app.ts'), [JSON.stringify(config)], {
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  });
  const next = <T>() => new Promise<T>((done) => child.once('message', (m) => done(m as T)));
  const { port, inner } = await next<{ port: number; inner: number }>();
  const outcomes: Outcome[] = [];
  for (const asked of attempts) {
    const attempt = { ...asked, path: asked.path.replace('INNER', String(inner)) };
    const { times = 1 } = attempt;
    // Only the last try has the right password.
    for (let i = 1; i < times; i++) await send(port, attempt, `guess-${i}`);
    const answer = await send(port, attempt);
    const told = next<{ events: SecurityEvent[] }>();
    child.send('events');
    outcomes.push({ ...answer, ...(await told) });
  }
  child.disconnect();
  return outcomes;
}
