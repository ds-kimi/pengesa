import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCandidates,
  classifyHost,
  detectPathTraversal,
  detectShellInjection,
  detectSsrf,
} from '../packages/core/src/index.ts';

// Random values from a fixed seed, judged by the program that reads them in
// real life: the URL parser, `path.resolve`, a shell.

type Pick = <T>(list: readonly T[]) => T;

function randomFrom(seed: number): Pick {
  let state = seed;
  return (list) => {
    // `Math.imul`: a plain product passes 2^53 and repeats itself after 10,000 draws.
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return list[Math.floor((state / 0x80000000) * list.length)] as never;
  };
}

function pieces(pick: Pick, from: readonly string[], most: number): string {
  const count = 1 + pick([...Array(most).keys()]);
  return Array.from({ length: count }, () => pick(from)).join('');
}

const candidates = (value: string) => buildCandidates([{ source: 'query', key: 'q', value }]);
const PORTS: Record<string, number> = { 'http:': 80, 'ws:': 80, 'https:': 443, 'wss:': 443 };

describe('against the program that reads the value', () => {
  it('finds every URL that `new URL` leads inside the network', () => {
    const pick = randomFrom(11);
    const from =
      '/ / \\ : @ # ? . a & % http ws: 127.0.0.1 localhost 0x7f.1 0177.1 2130706433 [::1] :80 :00080 %31 %2e'
        .split(' ')
        .concat('\t', '\u00ad', '\u200b', '\u3002', '\uff11', '\u24db');
    const missed: string[] = [];
    let judged = 0;
    for (let i = 0; i < 40_000; i++) {
      const value = pick(['', 'http:', 'http://', '//', 'https:/']) + pieces(pick, from, 6);
      if (!URL.canParse(value, 'http://example.org/')) continue;
      const url = new URL(value, 'http://example.org/');
      const standard = PORTS[url.protocol];
      if (!standard || classifyHost(url.hostname) === 'public') continue;
      judged++;
      const port = Number(url.port) || standard;
      if (!detectSsrf({ host: url.hostname, port }, candidates(value))) missed.push(value);
    }
    expect(judged).toBeGreaterThan(1_000);
    expect(missed).toEqual([]);
  });

  it('finds every absolute path that `resolve` leads to a file', () => {
    const pick = randomFrom(12);
    const missed: string[] = [];
    for (let i = 0; i < 20_000; i++) {
      const value = `/${pieces(pick, ['/', '.', '..', 'etc', 'passwd', './', '../', '/x'], 8)}`;
      const path = posix.resolve('/srv/app/data', value);
      if (path !== '/' && !detectPathTraversal(path, candidates(value))) missed.push(value);
    }
    expect(missed).toEqual([]);
  });

  it('finds every climb that `join` and `new URL` apply', () => {
    const pick = randomFrom(15);
    const base = '/srv/app/data/up';
    const from = ['..', '../', '/', './', 'a', 'b/', '%2e', '%62', '?', '#', '\t', 'x\\y', '%3f'];
    const reads = [
      (value: string) => posix.join(base, value),
      (value: string) => posix.normalize(`${base}/${value}`),
      (value: string) =>
        decodeURIComponent(new URL(`./up/${value}`, 'file:///srv/app/data/x').pathname),
    ];
    const missed: string[] = [];
    let judged = 0;
    for (let i = 0; i < 30_000; i++) {
      const value = `${pieces(pick, from, 6)}/key${pick(['', '#', '?x'])}`;
      const path = pick(reads)(value);
      if (path.startsWith(base) || !path.includes('key')) continue;
      judged++;
      if (!detectPathTraversal(path, candidates(value))) missed.push(`${value} -> ${path}`);
    }
    expect(judged).toBeGreaterThan(1_000);
    expect(missed).toEqual([]);
  });

  it.skipIf(process.platform === 'win32')(
    'finds what `sh` reads as more than text',
    () => {
      const pick = randomFrom(13);
      const cwd = mkdtempSync(join(tmpdir(), 'pengesa-sh-'));
      const places: Array<(v: string) => string> = [
        (v) => v,
        (v) => `"${v}"`,
        (v) => `'${v}'`,
        (v) => `"it's ${v}"`,
        (v) => `x # it's\nprintf '%s,' ${v}`,
      ];
      const plain = new Map<unknown, string>();
      const missed: string[] = [];
      let changed = 0;
      for (let i = 0; i < 200; i++) {
        const value = `a${pieces(pick, [...'ab \'"$`\\;&|()\n'], 5)}`;
        const place = pick(places);
        const command = (text: string) => `printf '%s,' ${place(text)}`;
        const run = (text: string) =>
          spawnSync('/bin/sh', ['-c', command(text)], {
            cwd,
            env: { PATH: '/nonexistent' },
            encoding: 'utf8',
          });
        const marked = plain.get(place) ?? run('MARK').stdout;
        plain.set(place, marked);
        const { stdout, stderr } = run(value);
        if (!stderr && stdout === marked.replace('MARK', () => value)) continue;
        changed++;
        if (!detectShellInjection(command(value), candidates(value))) missed.push(command(value));
      }
      rmSync(cwd, { recursive: true, force: true });
      expect(changed).toBeGreaterThan(80);
      expect(missed).toEqual([]);
    },
    20_000,
  );

  it('leaves every value that was put in single quotes for the shell', () => {
    const pick = randomFrom(14);
    const wrong: string[] = [];
    for (let i = 0; i < 5_000; i++) {
      const value = pieces(pick, [...'ab \'"$`;&|()#\n'], 6);
      const command = `echo '${value.replaceAll("'", "'\\''")}'`;
      const raw = [{ text: value, source: 'query', key: 'q', original: value } as const];
      if (detectShellInjection(command, raw)) wrong.push(command);
    }
    expect(wrong).toEqual([]);
  });
});
