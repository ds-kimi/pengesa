import { appendFileSync, existsSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import type { SecurityEvent } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { startDashboard } from '../../src/dashboard/start.ts';
import { readEvents } from '../../src/events/read/files.ts';
import { follow } from '../../src/events/read/follow.ts';
import { asEvent } from '../../src/events/read/parse.ts';
import { code } from '../../src/report/markdown.ts';
import { line, sample, until } from '../support/events.ts';
import { link } from '../support/link.ts';
import { cli, json, project } from '../support/project.ts';

describe('events of a wrong shape', () => {
  const finding = sample().findings[0]!;
  const request = sample().request;
  const odd: Record<string, object> = {
    'a value that is no text': { findings: [{ ...finding, value: { toString: 1 } }] },
    'an address that is no text': { request: { ...request, ip: ['1'] } },
    'an agent that is no text': { request: { ...request, userAgent: 5 } },
    'an error that is no text': { error: {} },
    'a time with words in it': { time: 'Dec 19 2026 (<img src=x>)' },
    'a time out of reach': { time: '+275760-09-13T00:00:00.000Z' },
  };
  for (const [name, over] of Object.entries(odd))
    it(`skips ${name}`, () => {
      expect(asEvent({ ...sample(), ...over })).toBeUndefined();
    });
});

describe('reading event files', () => {
  it('reads a file line by line past the size of one text', () => {
    const root = project({ 'e.jsonl': `${line(sample())}é\n`.repeat(50) + line(sample()).trim() });
    expect(readEvents([join(root, 'e.jsonl')], 1_000)).toHaveLength(51);
  });

  it('keeps a letter written in two halves, and the last lines before a rotation', async () => {
    const root = project({ 'e.jsonl': '' });
    const file = join(root, 'e.jsonl');
    const got: SecurityEvent[] = [];
    const stop = follow(file, (events) => got.push(...events), 40);
    const bytes = Buffer.from(line(sample({ engine: 'é' })));
    const half = bytes.indexOf(0xc3) + 1;
    appendFileSync(file, bytes.subarray(0, half));
    await new Promise((done) => setTimeout(done, 200));
    appendFileSync(file, bytes.subarray(half));
    await until(() => got.length === 1);
    appendFileSync(file, line(sample({ engine: 'last' })));
    renameSync(file, `${file}.1`);
    writeFileSync(file, line(sample({ engine: 'first' })));
    await until(() => got.length === 3);
    stop();
    expect(got.map((event) => event.engine)).toEqual(['é', 'last', 'first']);
  });

  it('says that a file is missing, and not only that there are no events', async () => {
    const { stderr } = await cli(project({}), 'report', 'evnets.jsonl');
    expect(stderr).toContain('evnets.jsonl does not exist');
  });
});

describe('what the command line prints and writes', () => {
  it('removes terminal codes from every command', async () => {
    const root = project({ 'package.json': json({ name: 'a' }) });
    const route = { method: 'GET', path: '/\u001b]0;x\u0007', hits: 1, statuses: {}, sinks: [] };
    const routes = [{ ...route, params: [], body: {} }];
    writeFileSync(join(root, 's.json'), JSON.stringify({ schema: 1, pid: 1, routes }));
    const { stdout, stderr } = await cli(root, 'routes', '--status', 's.json');
    expect(stdout).toContain('/]0;x');
    // biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
    expect(stdout + stderr).not.toMatch(/[\u001b\u0007]/);
  });

  it('keeps a value with a backslash before a bar in its cell', () => {
    expect(code('a\\|<img src=x>')).not.toMatch(/\\\\\|/);
    // The control character goes later, and must not leave the two side by side.
    expect(code('a\\\u0007|<img src=x>')).not.toMatch(/\\\\\|/);
  });

  it('writes no file through a link that leads out of the project', async () => {
    const away = project({});
    const root = project({ 'package.json': json({ dependencies: { next: '16.5.3' } }) });
    link(away, join(root, 'src'));
    link(join(away, 'report.md'), join(root, 'report.md'));
    writeFileSync(join(away, 'x'), '');
    const { code: exit } = await cli(root, 'report', '--out', 'report.md');
    expect(exit).toBe(1);
    expect(existsSync(join(away, 'report.md'))).toBe(false);
  });

  it('knows no command by the name of a method of objects', async () => {
    expect((await cli(project({}), 'constructor')).stderr).toContain('Unknown command');
  });
});

describe('replay', () => {
  it('refuses a mode it does not know, a folder with no case, and names a broken file', async () => {
    const root = project({
      'one.json': json({ request: { url: '/' } }),
      'bad.jsonl': '{"request":{"url":"/"}}\n{oops\n',
      'none/readme.md': '',
    });
    expect((await cli(root, 'replay', 'one.json', '--mode', 'blok')).code).toBe(1);
    expect((await cli(root, 'replay', 'none')).stderr).toContain('no recorded request');
    expect((await cli(root, 'replay', 'bad.jsonl')).stderr).toContain('bad.jsonl[1]');
  });
});

describe('dashboard start', () => {
  it('leaves nothing running when the port is taken', async () => {
    const taken = createServer();
    await new Promise<void>((done) => taken.listen(0, '127.0.0.1', done));
    const { port } = taken.address() as { port: number };
    const before = process.getActiveResourcesInfo().filter((name) => name === 'Timeout').length;
    await expect(startDashboard({ files: ['/none'], port })).rejects.toThrow('EADDRINUSE');
    const after = process.getActiveResourcesInfo().filter((name) => name === 'Timeout').length;
    expect(after).toBeLessThanOrEqual(before);
    taken.close();
  });
});

describe('init', () => {
  it('says that a package.json cannot be read, reads one with a byte order mark', async () => {
    const broken = await cli(project({ 'package.json': 'null' }), 'init');
    expect(broken.stderr).toContain('package.json');
    expect(broken.stderr).not.toContain('Cannot read properties');
    const marked = project({ 'package.json': `\ufeff${json({ dependencies: { koa: '3.0.0' } })}` });
    expect((await cli(marked, 'init')).stdout).toContain('Koa');
  });

  it('does not tell to load pengesa twice, nor that mode block is enough', async () => {
    const scripts = { start: 'node --import ./pengesa.mjs server.js' };
    const { stdout } = await cli(project({ 'package.json': json({ scripts }) }), 'init');
    expect(stdout).not.toContain('Load pengesa first');
    expect(stdout).toContain('name each detection rule');
  });
});
