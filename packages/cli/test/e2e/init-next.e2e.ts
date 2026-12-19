import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { must, sources, workspace } from './support/apps.ts';

// `npx pengesa init` on what create-next-app produces, then `next build`
// with no manual edit, then `init` again, which must change nothing.

interface Variant {
  name: string;
  version: string;
  flags: string[];
  /** Run in the app before `init`. */
  prepare?: (app: string) => void;
  init: string[];
  expect: (files: Record<string, string>, initOutput: string) => void;
}

const OWN_INSTRUMENTATION = "export function register() {\n  console.log('own');\n}\n";

const VARIANTS: Variant[] = [
  {
    name: 'Next 16, cacheComponents on, root layout, Edge host',
    version: '16.5.3',
    flags: ['--cache-components'],
    init: ['--edge'],
    expect: (files) => {
      expect(files['instrumentation.ts']).toContain("from 'pengesa/next'");
      expect(files['proxy.ts']).toContain('export const proxy = withPengesa(');
    },
  },
  {
    name: 'Next 16, cacheComponents off, src/ layout',
    version: '16.5.3',
    flags: ['--src-dir'],
    init: [],
    expect: (files) => {
      expect(files['src/instrumentation.ts']).toContain("from 'pengesa/next'");
      expect(files['instrumentation.ts']).toBeUndefined();
    },
  },
  {
    name: 'Next 15 with its own instrumentation.ts, Edge middleware',
    version: '15.5.31',
    flags: [],
    prepare: (app) => writeFileSync(join(app, 'instrumentation.ts'), OWN_INSTRUMENTATION),
    init: ['--edge'],
    expect: (files, output) => {
      expect(files['instrumentation.ts']).toBe(OWN_INSTRUMENTATION);
      expect(output).toContain('instrumentation.ts: not edited. Add these lines:');
      expect(files['middleware.ts']).toContain('export const middleware = withPengesa(');
    },
  },
];

const space = workspace();
afterAll(() => space.remove());

for (const variant of VARIANTS) {
  describe(`pengesa init: ${variant.name}`, () => {
    const app = join(space.dir, variant.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase());
    let initOutput = '';

    beforeAll(() => {
      const base = [
        '--yes',
        '--ts',
        '--app',
        '--no-tailwind',
        '--no-eslint',
        '--no-react-compiler',
      ];
      const quiet = ['--use-npm', '--disable-git', '--skip-install'];
      must(
        'npx',
        ['--yes', `create-next-app@${variant.version}`, app, ...base, ...variant.flags, ...quiet],
        space.dir,
      );
      must('npm', ['install', '--no-audit', '--no-fund', space.tarball], app);
      variant.prepare?.(app);
      initOutput = must('npx', ['pengesa', 'init', ...variant.init], app);
    });

    it('writes the entry files', () => {
      variant.expect(sources(app), initOutput);
      expect(initOutput).toContain('Mode is monitor');
    });

    it('builds with next build and no manual edit', () => {
      expect(must('npm', ['run', 'build'], app)).toMatch(
        /Compiled successfully|Generating static pages/,
      );
    });

    it('changes nothing when run a second time', () => {
      const before = sources(app);
      const output = must('npx', ['pengesa', 'init', ...variant.init], app);
      expect(sources(app)).toEqual(before);
      expect(output).not.toContain('created');
    });
  });
}
