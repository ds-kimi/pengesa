// Bundles the core test suite with the vitest stand-in and runs it inside
// the Edge runtime VM and inside workerd (through Miniflare).
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EdgeVM } from '@edge-runtime/vm';
import { Miniflare } from 'miniflare';
import { rolldown } from 'rolldown';
import type { SuiteResult } from './shim.ts';

const here = dirname(fileURLToPath(import.meta.url));
const testDir = join(here, '..');
const ENTRY = '\0pengesa-edge-entry';

/** One IIFE that registers every core test and exposes `__pengesaRun`. */
export async function buildSuite(): Promise<string> {
  const files = readdirSync(testDir).filter((f) => f.endsWith('.test.ts') && f !== 'edge.test.ts');
  const source = [
    ...files.map((f) => `import ${JSON.stringify(join(testDir, f))};`),
    `import { runAll } from ${JSON.stringify(join(here, 'shim.ts'))};`,
    'globalThis.__pengesaRun = runAll;',
  ].join('\n');
  const bundle = await rolldown({
    input: ENTRY,
    platform: 'browser',
    resolve: { alias: { vitest: join(here, 'shim.ts') } },
    plugins: [
      {
        name: 'entry',
        resolveId: (id) => (id === ENTRY ? id : null),
        load: (id) => (id === ENTRY ? source : null),
      },
    ],
  });
  const { output } = await bundle.generate({ format: 'iife' });
  await bundle.close();
  return output[0].code;
}

export async function runInEdgeVm(code: string): Promise<SuiteResult> {
  const vm = new EdgeVM();
  vm.evaluate(code);
  const result = await vm.evaluate<Promise<SuiteResult>>('__pengesaRun()');
  return JSON.parse(JSON.stringify(result));
}

export async function runInWorkerd(code: string): Promise<SuiteResult> {
  const worker = `${code}\nexport default { async fetch() { return Response.json(await globalThis.__pengesaRun()); } };`;
  const mf = new Miniflare({
    workers: [
      {
        config: {
          name: 'pengesa-core-tests',
          compatibilityDate: '2026-12-01',
          manifest: {
            mainModule: 'tests.mjs',
            modules: { 'tests.mjs': { type: 'esm', contents: worker } },
          },
        },
      },
    ],
  });
  try {
    const response = await mf.dispatchFetch('http://localhost/');
    return (await response.json()) as SuiteResult;
  } finally {
    await mf.dispose();
  }
}
