import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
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

  it('starts the file again with keep 0', async () => {
    const path = join(folder(), 'events.jsonl');
    const line = `${JSON.stringify({ pengesa: event })}\n`.length;
    const sink = fileSink({ path, maxBytes: line, keep: 0, maxBatch: 1 });
    for (let i = 0; i < 3; i++) sink.write(event);
    await sink.flush();
    expect(statSync(path).size).toBe(line);
    expect(existsSync(`${path}.1`)).toBe(false);
  });
});
