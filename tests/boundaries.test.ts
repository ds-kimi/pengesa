import { readdirSync, readFileSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const packagesDir = join(root, 'packages');

// Which internal packages each package may import. No part that
// serves requests imports `ai` or `judge`: a language model gets near them only
// when the application itself imports `pengesa/judge` and passes it in. Only
// the command line and `judge` use `ai`, and the published package assembles
// everything.
const allowed: Record<string, readonly string[]> = {
  core: [],
  rules: ['core'],
  node: ['core'],
  fetch: ['core', 'rules'],
  next: ['core', 'fetch', 'node', 'rules'],
  express: ['core', 'node', 'rules'],
  fastify: ['core', 'node', 'rules'],
  hono: ['core', 'fetch', 'node', 'rules'],
  koa: ['core', 'node', 'rules'],
  ai: ['core'],
  judge: ['core', 'ai'],
  cli: ['core', 'node', 'rules', 'ai'],
  pengesa: [
    'core',
    'fetch',
    'node',
    'rules',
    'next',
    'express',
    'fastify',
    'hono',
    'koa',
    'ai',
    'judge',
    'cli',
  ],
};

// Packages that must run on Edge runtimes: no Node builtin, with or without
// the `node:` prefix.
const edgeSafe = ['core', 'rules', 'fetch'];

const builtins = new Set(builtinModules.flatMap((m) => [m, `node:${m}`]));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(?:[cm]?ts|tsx)$/.test(name) ? [path] : [];
  });
}

// Static imports, re-exports, dynamic imports and require calls.
const specifierPattern =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bexport\s*\*\s*from\s*)['"]([^'"]+)['"]/g;

function specifiers(file: string): string[] {
  const code = readFileSync(file, 'utf8');
  return [...code.matchAll(specifierPattern)].map((m) => m[1] as string);
}

const packages = readdirSync(packagesDir).filter((name) =>
  statSync(join(packagesDir, name)).isDirectory(),
);

describe('package boundaries', () => {
  it('knows every package', () => {
    expect(packages.sort()).toEqual(Object.keys(allowed).sort());
  });

  for (const name of packages) {
    const src = join(packagesDir, name, 'src');
    const manifest = JSON.parse(readFileSync(join(packagesDir, name, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    it(`${name} imports only the internal packages it may`, () => {
      const may = new Set(allowed[name]);
      const bad: string[] = [];
      for (const file of sourceFiles(src)) {
        for (const spec of specifiers(file)) {
          const m = /^@pengesa\/([^/]+)/.exec(spec);
          if (m && !may.has(m[1] as string)) bad.push(`${relative(root, file)}: ${spec}`);
        }
      }
      expect(bad).toEqual([]);
    });

    it(`${name} declares only the internal packages it may`, () => {
      const declared = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })
        .filter((d) => d.startsWith('@pengesa/'))
        .map((d) => d.slice('@pengesa/'.length));
      const may = new Set(allowed[name]);
      expect(declared.filter((d) => !may.has(d))).toEqual([]);
    });

    if (edgeSafe.includes(name)) {
      it(`${name} imports no Node builtin`, () => {
        const bad: string[] = [];
        for (const file of [...sourceFiles(src)]) {
          for (const spec of specifiers(file)) {
            if (builtins.has(spec) || spec.startsWith('node:')) {
              bad.push(`${relative(root, file)}: ${spec}`);
            }
          }
        }
        expect(bad).toEqual([]);
      });
    }
  }
});

describe('the boundary checker', () => {
  it('finds every import form', () => {
    const code = [
      "import a from 'node:fs';",
      'import { b } from "@pengesa/cli";',
      "export * from '@pengesa/ai';",
      "export { c } from 'path';",
      "const d = await import('node:net');",
      "const e = require('child_process');",
      "import 'node:http';",
    ].join('\n');
    const found = [...code.matchAll(specifierPattern)].map((m) => m[1]);
    expect(found).toEqual([
      'node:fs',
      '@pengesa/cli',
      '@pengesa/ai',
      'path',
      'node:net',
      'child_process',
      'node:http',
    ]);
  });
});
