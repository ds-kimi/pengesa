import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cli, json, project } from '../packages/cli/test/support/project.ts';
import { ENGINE_RULES, RULE_IDS, SINK_RULES } from '../packages/core/src/index.ts';
import { defaultRules, serverRules } from '../packages/rules/src/index.ts';
import { exportsOf } from '../scripts/features/code/exports.ts';
import { anchors, blocks, namedFiles, ownLinks, pages, read, root } from './support/docs.ts';

/** The part of a page under the heading `title`, up to the next one of its level. */
function section(text: string, title: string): string {
  const parts = text.split(/^(?=## )/m);
  return parts.find((part) => part.startsWith(`## ${title}\n`)) ?? '';
}

describe('links', () => {
  it.each(pages())('%s leads to files and headings that exist', (page) => {
    const broken = ownLinks(page, read(page)).filter(({ path, anchor }) => {
      if (!existsSync(join(root, path))) return true;
      return anchor !== undefined && path.endsWith('.md') && !anchors(read(path)).has(anchor);
    });
    expect(broken).toEqual([]);
  });

  it('reach every guide from the first page of the guides', () => {
    const linked = ownLinks('docs/guides/README.md', read('docs/guides/README.md'));
    const guides = readdirSync(join(root, 'docs/guides')).filter((name) => name !== 'README.md');
    const missing = guides.filter((name) => !linked.some(({ path }) => path.endsWith(`/${name}`)));
    expect(missing).toEqual([]);
  });
});

describe('docs/reference/api.md', () => {
  const api = read('docs/reference/api.md');
  const shared = section(api, 'In every adapter');
  const files = readdirSync(join(root, 'packages/pengesa/src')).filter((f) => f !== 'cli.ts');

  it.each(files)('has every export of %s', (file) => {
    const entry = file.replace(/(?:-edge)?\.ts$/, '');
    const own = section(api, entry === 'index' ? '`pengesa`' : `\`pengesa/${entry}\``);
    expect(own).not.toBe('');
    const text = own.includes('(#in-every-adapter)') ? own + shared : own;
    const names = exportsOf(`packages/pengesa/src/${file}`);
    expect(names.length).toBeGreaterThan(5);
    const code = [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]).join('\n');
    expect(names.filter((name) => !new RegExp(`\\b${name}\\b`).test(code))).toEqual([]);
  });
});

describe('docs/reference/cli.md', () => {
  const page = read('docs/reference/cli.md');
  const FORGE = ['forge map', 'forge check', 'forge report'];

  it('has every command', async () => {
    const { stdout } = await cli(root, 'help');
    const names = [...stdout.matchAll(/^ {2}(\w+) {2,}\S/gm)].map((m) => m[1] as string);
    expect(names.length).toBeGreaterThan(8);
    const missing = names.filter((name) => !['forge', 'help', 'version'].includes(name));
    expect(missing.filter((name) => !section(page, name))).toEqual([]);
    const { stdout: forge } = await cli(root, 'forge', '--help');
    const under = [...forge.matchAll(/^ {2}(\w+) {2,}\S/gm)].map((m) => `forge ${m[1]}`);
    expect(under).toEqual(FORGE);
  });

  const commands = [...page.matchAll(/^## (.+)$/gm)].map((m) => m[1] as string);
  it.each(commands)('has every option of %s, and no other', async (command) => {
    const { stdout, code } = await cli(root, ...command.split(' '), '--help');
    expect(code).toBe(0);
    const optionsOf = (text: string) => new Set(text.match(/--[a-z][a-z-]*/g));
    const told = optionsOf(stdout);
    const written = optionsOf(section(page, command));
    expect([...told].filter((option) => !written.has(option))).toEqual([]);
    expect([...written].filter((option) => !told.has(option))).toEqual([]);
  });
});

describe('docs/reference/rules.md', () => {
  it('has every rule with its level, and no other', () => {
    const rows = read('docs/reference/rules.md').matchAll(/^\| `([\w.-]+)` \| (\w+) \|/gm);
    const written = [...rows].map((m) => `${m[1]} ${m[2]}`);
    const known = [
      ...Object.values(SINK_RULES),
      ...Object.values(ENGINE_RULES),
      ...defaultRules,
      ...serverRules,
    ];
    const all = new Set(known.map(({ id, level }) => `${id} ${level}`));
    expect(written.sort()).toEqual([...all].sort());
  });

  it('has the ids that a setting is checked against', () => {
    const rules = [...Object.values(SINK_RULES), ...Object.values(ENGINE_RULES), ...defaultRules];
    const ids = new Set([...rules, ...serverRules].map(({ id }) => id));
    expect([...RULE_IDS].sort()).toEqual([...ids].sort());
  });
});

const CORE = pathToFileURL(join(root, 'packages/core/src/index.ts')).href;

/** An app with `files`, and the sources of this repository as its `pengesa`. */
const appWith = (files: Record<string, string>) =>
  project({
    'package.json': json({ name: 'shop', type: 'module' }),
    'node_modules/pengesa/package.json': json({
      ...{ name: 'pengesa', type: 'module', exports: './index.js' },
    }),
    'node_modules/pengesa/index.js': `export * from ${JSON.stringify(CORE)};\n`,
    ...files,
  });

describe('detectors in the guides', () => {
  it.each([
    ['recipes.md', 11],
    ['forge.md', 1],
  ])('%s: forge check proves each as it is written', async (page, count) => {
    const files = Object.entries(namedFiles(read(`docs/guides/${page}`)));
    // The page also shows how an index is written in TypeScript.
    const own = files.filter(
      ([name]) => name.startsWith('pengesa/detectors/') && !name.endsWith('/index.ts'),
    );
    const { stdout } = await cli(appWith(Object.fromEntries(own)), 'forge', 'check', '--json');
    const { detectors } = JSON.parse(stdout) as {
      detectors: Array<{ id: string; verdict: string; reasons: string[] }>;
    };
    expect(detectors.filter(({ verdict }) => verdict !== 'proved')).toEqual([]);
    expect(detectors).toHaveLength(count);
  });
});

/** Compiler settings of an app that uses pengesa, with the sources in place of the package. */
const TSCONFIG = json({
  extends: join(root, 'tsconfig.base.json'),
  compilerOptions: {
    isolatedDeclarations: false,
    exactOptionalPropertyTypes: false,
    // An index in TypeScript may import a detector that the page has in JavaScript.
    allowJs: true,
    declaration: false,
    types: ['node'],
    typeRoots: [join(root, 'node_modules/@types')],
    paths: {
      pengesa: [join(root, 'packages/pengesa/src/index.ts')],
      'pengesa/*': [join(root, 'packages/pengesa/src/*.ts')],
      pg: [join(root, 'node_modules/@types/pg')],
    },
  },
  include: ['**/*.ts'],
});

/** What the examples take from the app around them: packages that are not installed here, and its own names. */
const AROUND = `declare module '@prisma/client' {
  export class PrismaClient {}
}
declare module 'hono';
declare module 'zod' {
  interface Text { max(length: number): Text }
  type Schema<T> = import('pengesa/next').StandardSchema<T>;
  export const z: { string(): Text; object<S>(shape: S): Schema<{ [K in keyof S]: string }> };
}
declare module 'ioredis';
declare const app: { use(middleware: unknown): void };
declare const config: import('pengesa/node').PengesaConfig;
declare const db: import('pg').Pool;
declare const env: { RATE_LIMITS: import('pengesa/stores').KvNamespaceLike };
declare function search(q: string): Promise<unknown>;
declare function isSignedIn(): Promise<boolean>;
`;

describe('TypeScript in the guides', () => {
  it('type-checks, but for what is marked as a fragment', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pengesa-docs-'));
    try {
      writeFileSync(join(dir, 'tsconfig.json'), TSCONFIG);
      writeFileSync(join(dir, 'around.d.ts'), AROUND);
      for (const page of pages().filter((name) => name.startsWith('docs/guides/')))
        for (const { lang, note, code, line } of blocks(read(page))) {
          const given = Object.keys(namedFiles(`\`\`\`\n${code}\`\`\``))[0];
          if (note === 'fragment' || (lang !== 'ts' && !(lang === 'js' && given))) continue;
          const name = given ?? `line-${line}.ts`;
          const file = join(dir, page.replace(/^docs\/guides\/|\.md$/g, ''), name);
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, `${code}\nexport {};\n`);
        }
      const tsc = join(root, 'node_modules/typescript/bin/tsc');
      const { stdout } = spawnSync(process.execPath, [tsc, '-p', dir], { encoding: 'utf8' });
      expect(stdout).toBe('');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
