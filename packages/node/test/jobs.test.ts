import type { SecurityEvent } from '@pengesa/core';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { currentContext, guard, guardJob, install, untrusted } from '../src/index.ts';

// guardJob() and untrusted() in monitor mode, which is the default: a
// stored value that changes a query is reported and the query runs.

const events: SecurityEvent[] = [];
const errors: unknown[] = [];
install(
  {},
  {
    log: false,
    sinks: [{ name: 'test', write: (e) => void events.push(e) }],
    onError: (e) => errors.push(e),
  },
);

const db = guard(new Database(':memory:'));
db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann'), ('bob')");
const ATTACK = "x' OR '1'='1";
const find = (name: string) => db.prepare(`SELECT * FROM users WHERE name = '${name}'`).all();

describe('in monitor mode', () => {
  it('reports the stored value and lets the query run', () => {
    const rows = guardJob('digest', () => find(untrusted(ATTACK)))();
    expect(rows).toHaveLength(2);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'flag',
      mode: 'monitor',
      request: { method: 'JOB', path: '/digest' },
      findings: [{ ruleId: 'sqli.sink', action: 'flag', wouldBlock: false, source: 'stored' }],
    });
  });

  it('keeps the context of a job that answers in parts, until its last one', () => {
    const inside = () => Boolean(currentContext()?.ended?.());
    const parts = guardJob('parts', function* () {
      const context = currentContext();
      yield [context?.job, inside()];
      return context;
    })();
    expect(parts.next().value).toEqual(['parts', false]);
    expect(currentContext()).toBeUndefined();
    const { value } = parts.next() as { value: ReturnType<typeof currentContext> };
    expect(value?.ended?.()).toBe(true);
  });

  it('has as many parameters as the handler: Bull and BullMQ read that', () => {
    const { name, length } = guardJob('mail', function send(_job: object, _done: () => void) {});
    expect([name, length]).toEqual(['send', 2]);
  });

  it('gives a job a context of its own, and none after it', () => {
    guardJob('look', () => expect(currentContext()?.job).toBe('look'))();
    expect(currentContext()).toBeUndefined();
  });

  it('leaves a failed job nobody awaits to the process, as without pengesa', async () => {
    const lost: unknown[] = [];
    const others = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    process.on('unhandledRejection', (reason) => lost.push(reason));
    const failure = new Error('lost');
    void guardJob('fails', () => Promise.reject(failure))();
    await new Promise((resolve) => setTimeout(resolve, 20));
    process.removeAllListeners('unhandledRejection');
    for (const listener of others) process.on('unhandledRejection', listener);
    expect(lost).toEqual([failure]);
    await expect(guardJob('fails', () => Promise.reject(failure))()).rejects.toBe(failure);
  });

  it('hands on a promise that carries something, as `promisify(exec)` gives', async () => {
    const child = Object.assign(Promise.resolve('out'), { child: 1 });
    expect(guardJob('runs', () => child)()).toBe(child);
  });

  it('says once that untrusted() outside a request or job checks nothing', () => {
    expect(untrusted(ATTACK)).toBe(ATTACK);
    expect(untrusted({ a: ATTACK })).toEqual({ a: ATTACK });
    expect(errors.map(String)).toEqual([
      expect.stringContaining('untrusted() was called outside a request and outside guardJob()'),
    ]);
  });

  it('walks rows, nested documents and cycles, and skips what has no text', () => {
    const row: Record<string, unknown> = {
      name: 'n1',
      tags: ['t1', { deep: 't2' }],
      when: new Date(0),
      bytes: Buffer.from('not text'),
      count: 3,
    };
    row.self = row;
    let stored: unknown;
    guardJob('walk', () => {
      untrusted(row);
      stored = [...(currentContext()?.stored?.values() ?? [])]
        .filter((v) => !v.isKey)
        .map((v) => [v.key, v.value]);
    })();
    expect(stored).toEqual([
      ['name', 'n1'],
      ['tags.0', 't1'],
      ['tags.1.deep', 't2'],
      ['count', '3'],
    ]);
  });
});
