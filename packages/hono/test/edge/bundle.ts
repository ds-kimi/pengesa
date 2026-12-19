import { join } from 'node:path';
import { rolldown } from 'rolldown';

const ENTRY = '\0pengesa-hono-edge';
const scenarios = join(import.meta.dirname, 'scenarios.ts');

/**
 * The scenarios and Hono in one ES module for a runtime with no Node API,
 * ending with `tail` (how that runtime reports the result).
 */
export async function bundle(tail: string): Promise<string> {
  const source = `import { run } from ${JSON.stringify(scenarios)};\n${tail}`;
  const build = await rolldown({
    input: ENTRY,
    platform: 'browser',
    plugins: [
      {
        name: 'entry',
        resolveId: (id) => (id === ENTRY ? id : null),
        load: (id) => (id === ENTRY ? source : null),
      },
    ],
  });
  const { output } = await build.generate({ format: 'esm' });
  await build.close();
  return output[0].code;
}
