import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EVENT_SCHEMA, type SecurityEvent } from '@pengesa/core';
import { afterEach, describe, expect, it } from 'vitest';
import { fileSink } from '../src/index.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pengesa-file-sink-'));
  dirs.push(dir);
  return dir;
}

const event: SecurityEvent = {
  schema: EVENT_SCHEMA,
  engine: '0.0.0',
  time: '2026-12-19T10:00:00.000Z',
  type: 'block',
  mode: 'block',
  request: { method: 'POST', path: '/login' },
  findings: [],
};

describe('fileSink', () => {
  it('appends one {"pengesa": event} line per event, owner-only, creating the folder', async () => {
    const path = join(folder(), 'nested', 'events.jsonl');
    const sink = fileSink({ path });
    sink.write(event);
    sink.write(event);
    await sink.flush();
    const lines = readFileSync(path, 'utf8').trim().split('\n');
    expect(lines.map((l) => JSON.parse(l))).toEqual([{ pengesa: event }, { pengesa: event }]);
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  it('goes on when the folder was removed, or could not be made at first', async () => {
    const parent = join(folder(), 'logs');
    writeFileSync(parent, 'in the way');
    const errors: unknown[] = [];
    const path = join(parent, 'events.jsonl');
    const sink = fileSink({ path, onError: (error) => errors.push(error) });
    const write = async () => {
      sink.write(event);
      await sink.flush();
      return existsSync(path);
    };
    expect([await write(), errors.length]).toEqual([false, 1]);
    rmSync(parent);
    expect(await write()).toBe(true);
    rmSync(parent, { recursive: true });
    expect([await write(), errors.length]).toEqual([true, 1]);
  });

  it('rotates past maxBytes and keeps `keep` old files', async () => {
    const path = join(folder(), 'events.jsonl');
    const line = `${JSON.stringify({ pengesa: event })}\n`.length;
    const sink = fileSink({ path, maxBytes: line * 2, keep: 2, maxBatch: 1 });
    for (let i = 0; i < 9; i++) sink.write(event);
    await sink.flush();
    expect(existsSync(`${path}.1`)).toBe(true);
    expect(existsSync(`${path}.2`)).toBe(true);
    expect(existsSync(`${path}.3`)).toBe(false);
    for (const file of [path, `${path}.1`, `${path}.2`]) {
      expect(statSync(file).size).toBeLessThanOrEqual(line * 2);
    }
  });

  it('moves old files only as far as the first free number', async () => {
    const path = join(folder(), 'events.jsonl');
    const old = { '': 'new', '.1': 'one', '.3': 'three' };
    for (const [end, text] of Object.entries(old)) writeFileSync(path + end, text);
    const sink = fileSink({ path, maxBytes: 1, keep: 5 });
    sink.write(event);
    await sink.flush();
    const texts = [1, 2, 3].map((i) => readFileSync(`${path}.${i}`, 'utf8'));
    expect(texts).toEqual(['new', 'one', 'three']);
    expect(existsSync(`${path}.4`)).toBe(false);
  });

  it('starts the file again with keep 0', async () => {
    const path = join(folder(), 'events.jsonl');
    const line = `${JSON.stringify({ pengesa: event })}\n`.length;
    const sink = fileSink({ path, maxBytes: line, keep: 0, maxBatch: 1 });
    for (let i = 0; i < 3; i++) sink.write(event);
    await sink.flush();
    expect(statSync(path).size).toBe(line);
    expect(existsSync(`${path}.1`)).toBe(false);
  });

  it('loses no event when the workers of a cluster rotate one file', async () => {
    const dir = folder();
    const path = join(dir, 'events.jsonl');
    // Each worker has a sink of its own; nothing orders their writes.
    const workers = Array.from({ length: 4 }, () =>
      fileSink({ path, maxBytes: 1_000, keep: 500, maxBatch: 1 }),
    );
    for (let i = 0; i < 400; i++)
      workers[i % 4]?.write({ ...event, request: { method: 'GET', path: `/${i}` } });
    await Promise.all(workers.map((worker) => worker.flush()));
    const files = readdirSync(dir);
    const lines = files.flatMap((file) => readFileSync(join(dir, file), 'utf8').trim().split('\n'));
    expect(new Set(lines).size).toBe(400);
    expect(files.length).toBeGreaterThan(1);
    expect(files.some((file) => file.endsWith('.lock'))).toBe(false);
  });

  it('rotates again after a worker died in the middle of it', async () => {
    const path = join(folder(), 'events.jsonl');
    writeFileSync(`${path}.lock`, '');
    const sink = fileSink({ path, maxBytes: 1, keep: 2, maxBatch: 1 });
    const send = async () => {
      sink.write(event);
      await sink.flush();
    };
    await send();
    await send();
    expect(existsSync(`${path}.1`)).toBe(false);
    utimesSync(`${path}.lock`, 1, 1);
    await send();
    await send();
    expect(existsSync(`${path}.1`)).toBe(true);
  });
});
