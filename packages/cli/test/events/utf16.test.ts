import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SecurityEvent } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { readEvents } from '../../src/events/read/files.ts';
import { follow } from '../../src/events/read/follow.ts';
import { line, sample, until } from '../support/events.ts';
import { cli, project } from '../support/project.ts';

// What `node app.js > app.log` writes in Windows PowerShell 5.1.
const powershell = (text: string) => Buffer.from(text.replaceAll('\n', '\r\n'), 'utf16le');
const MARK = Buffer.from([0xff, 0xfe]);
// Its last byte is 0x0a, and it is no newline.
const event = (engine: string) => sample({ engine: `${engine} ਊ` });

function saved(text: string): string {
  const path = join(project({}), 'app.log');
  writeFileSync(path, Buffer.concat([MARK, powershell(text)]));
  return path;
}

describe('a log saved as UTF-16', () => {
  it('has its events in the report', async () => {
    const path = saved(`listening\n${line(event('a'))}`);
    const { stdout } = await cli(join(path, '..'), 'report', 'app.log', '--since', '2026-12-01');
    expect(stdout).toContain('| Flagged | 1 |');
  });

  it('is read in parts like any other', () => {
    const path = saved(line(event('a')) + line(event('b')) + line(event('c')));
    for (const part of [7, 64, 501])
      expect(readEvents([path], part).map(({ engine }) => engine)).toEqual(['a ਊ', 'b ਊ', 'c ਊ']);
  });

  it('is followed, line by line', async () => {
    const path = saved(line(event('old')));
    const seen: SecurityEvent[] = [];
    const stop = follow(path, (events) => seen.push(...events), 20);
    const next = powershell(line(event('new')));
    appendFileSync(path, next.subarray(0, 121));
    await new Promise((done) => setTimeout(done, 100));
    appendFileSync(path, next.subarray(121));
    await until(() => seen.length === 1).finally(stop);
    expect(seen[0]?.engine).toBe('new ਊ');
  });
});
