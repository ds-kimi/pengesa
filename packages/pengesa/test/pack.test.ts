import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Packs the published package exactly as `npm publish` would (prepack runs
// the build) and inspects the tarball contents.

const pkgDir = join(import.meta.dirname, '..');
let work = '';
let unpacked = '';

interface Manifest {
  dependencies?: Record<string, string>;
  bundleDependencies?: unknown;
  bundledDependencies?: unknown;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
  bin?: Record<string, string>;
  exports: Record<string, unknown>;
  license?: string;
}
let manifest: Manifest;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

function targets(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(targets);
  return [];
}

beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), 'pengesa-pack-'));
  const shell = process.platform === 'win32';
  execFileSync('pnpm', ['pack', '--pack-destination', work], { cwd: pkgDir, stdio: 'pipe', shell });
  const tarball = readdirSync(work).find((f) => f.endsWith('.tgz'));
  if (!tarball) throw new Error('pnpm pack produced no tarball');
  execFileSync('tar', ['-xzf', tarball], { cwd: work, stdio: 'pipe' });
  unpacked = join(work, 'package');
  manifest = JSON.parse(readFileSync(join(unpacked, 'package.json'), 'utf8')) as Manifest;
}, 120_000);

afterAll(() => {
  if (work) rmSync(work, { recursive: true, force: true });
});

describe('published tarball', () => {
  it('has no runtime dependencies', () => {
    expect(manifest.dependencies ?? {}).toEqual({});
    expect(manifest.optionalDependencies ?? {}).toEqual({});
    expect(manifest.bundleDependencies ?? manifest.bundledDependencies).toBeUndefined();
  });

  it('declares frameworks only as optional peers, and no database driver', () => {
    const peers = Object.keys(manifest.peerDependencies ?? {});
    for (const peer of peers) expect(manifest.peerDependenciesMeta?.[peer]?.optional).toBe(true);
    for (const driver of ['pg', 'mysql2', 'better-sqlite3', 'postgres', 'mongodb']) {
      expect(peers).not.toContain(driver);
    }
  });

  it('ships only the build output, the skills, the manifest, the licence and the README', () => {
    const shipped = files(unpacked).map((f) => relative(unpacked, f).split('\\').join('/'));
    const outside = shipped.filter(
      (f) =>
        !/^(?:dist\/|skills\/.*\.md$)/.test(f) &&
        !['package.json', 'LICENSE', 'README.md'].includes(f),
    );
    expect(outside).toEqual([]);
    expect(shipped).toContain('LICENSE');
    expect(shipped).toContain('README.md');
    expect(manifest.license).toBe('Apache-2.0');
  });

  it('ships a README whose links work on npm, each one to a file of the repository', () => {
    const readme = readFileSync(join(unpacked, 'README.md'), 'utf8');
    const urls = [...readme.matchAll(/(?:\]\(|\b(?:src|srcset|href)=")([^)"\s]+)/g)].map(
      (m) => m[1] as string,
    );
    expect(urls.filter((url) => !/^(?:https:\/\/|#)/.test(url))).toEqual([]);
    const own =
      /^https:\/\/(?:raw\.githubusercontent\.com\/ds-kimi\/pengesa|github\.com\/ds-kimi\/pengesa\/blob)\/HEAD\/([^#?]+)/;
    const paths = urls.flatMap((url) => own.exec(url)?.[1] ?? []);
    expect(paths).toContain('brand/lockup-on-light.svg');
    expect(paths.filter((path) => !existsSync(join(pkgDir, '../..', path)))).toEqual([]);
  });

  it('ships the skills of the repository, where its own command finds them', () => {
    const own = join(pkgDir, '../../skills');
    const names = (dir: string) =>
      files(dir)
        .map((f) => relative(dir, f))
        .sort();
    expect(names(join(unpacked, 'skills'))).toEqual(names(own));
    const app = join(work, 'app');
    mkdirSync(app);
    const bin = join(unpacked, manifest.bin?.pengesa as string);
    execFileSync(process.execPath, [bin, 'skills', '--yes'], { cwd: app, stdio: 'pipe' });
    expect(names(join(app, '.claude/skills'))).toEqual(names(own));
  });

  it('finishes its work when whoever reads its output stops early', () => {
    const app = join(work, 'piped');
    mkdirSync(app);
    const bin = join(unpacked, manifest.bin?.pengesa as string);
    const reader = spawn(process.execPath, [bin, 'skills', '--yes'], { cwd: app });
    reader.stdout.destroy();
    let errors = '';
    reader.stderr.on('data', (chunk) => {
      errors += chunk;
    });
    return new Promise<void>((resolve, reject) => {
      reader.on('error', reject);
      reader.on('close', (code) => {
        expect({ code, errors }).toEqual({ code: 0, errors: '' });
        expect(existsSync(join(app, '.claude/skills/pengesa-setup/SKILL.md'))).toBe(true);
        resolve();
      });
    });
  });

  it('bundles the internal packages instead of depending on them', () => {
    const leaks = files(join(unpacked, 'dist')).filter((f) =>
      /['"]@pengesa\//.test(readFileSync(f, 'utf8')),
    );
    expect(leaks.map((f) => relative(unpacked, f))).toEqual([]);
  });

  it('leaves webpack no call to `createRequire` that it would replace with `undefined`', () => {
    // The command line is the one file nobody bundles.
    const named = files(join(unpacked, 'dist')).filter(
      (f) =>
        f.endsWith('.js') &&
        !f.endsWith('cli.js') &&
        /import\s*\{[^}]*\bcreateRequire\b[^}]*\}\s*from\s*['"](?:node:)?module['"]/.test(
          readFileSync(f, 'utf8'),
        ),
    );
    expect(named.map((f) => relative(unpacked, f))).toEqual([]);
  });

  it('points every export and the bin at a file in the tarball', () => {
    const all = [...targets(manifest.exports), ...targets(manifest.bin)];
    const missing = all.filter((t) => !existsSync(join(unpacked, t)));
    expect(missing).toEqual([]);
  });

  it('keeps Node out of the Edge entries', () => {
    const edge = new Set<string>();
    for (const value of Object.values(manifest.exports)) {
      if (value && typeof value === 'object') {
        for (const cond of ['edge-light', 'workerd'] as const) {
          const t = (value as Record<string, unknown>)[cond];
          if (typeof t === 'string') edge.add(t);
        }
      }
    }
    expect(edge.size).toBeGreaterThan(0);
    // Follow relative imports so shared chunks are checked too.
    const seen = new Set<string>();
    const queue = [...edge].map((t) => join(unpacked, t));
    const bad: string[] = [];
    while (queue.length) {
      const file = queue.pop() as string;
      if (seen.has(file)) continue;
      seen.add(file);
      const code = readFileSync(file, 'utf8');
      for (const m of code.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
        const spec = m[1] as string;
        if (spec.startsWith('.')) queue.push(join(file, '..', spec));
        else if (spec.startsWith('node:')) bad.push(`${relative(unpacked, file)}: ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('has an executable bin', () => {
    const bin = manifest.bin?.pengesa;
    expect(bin).toBeDefined();
    expect(
      readFileSync(join(unpacked, bin as string), 'utf8').startsWith('#!/usr/bin/env node'),
    ).toBe(true);
  });
});
