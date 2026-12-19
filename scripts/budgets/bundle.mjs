// Size of an entry of the published package once an application's bundler
// is done with it: one file, minified, then gzip, which is how Edge hosts
// count a function against their limit.
import { gzipSync } from 'node:zlib';
import { rolldown } from 'rolldown';

// What the application provides itself.
const EXTERNAL = [/^node:/, 'next', /^next\//, 'hono', /^hono\//];

/** Bundles `entry` the way an Edge build resolves it. Sizes in bytes. */
export async function bundleSize(entry) {
  const bundle = await rolldown({
    input: entry,
    platform: 'neutral',
    external: EXTERNAL,
    resolve: { conditionNames: ['edge-light', 'workerd', 'import'] },
    logLevel: 'silent',
  });
  const { output } = await bundle.generate({ format: 'esm', minify: true });
  await bundle.close();
  const code = output.map((chunk) => chunk.code ?? '').join('');
  return { minified: Buffer.byteLength(code), gzip: gzipSync(code, { level: 9 }).length };
}
