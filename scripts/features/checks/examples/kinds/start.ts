import type { Block } from '../../../../../tests/support/docs.ts';
import type { Problem } from '../../../list.ts';
import { cli, runIn } from '../app.ts';
import { failed, PAGE } from './failed.ts';

const IMPORT = "import { register as pengesa } from 'pengesa/next';\n";

/** `init` writes the file that the page shows. */
export async function initProblems(all: Block[]): Promise<Problem[]> {
  const app = {
    'package.json': '{"dependencies":{"next":"16"}}',
    'tsconfig.json': '{}',
    'app/page.tsx': '',
  };
  const { out } = await cli(app, 'init', '--dry-run', '--no-edge');
  const block = all.find(({ code }) => code.includes('export function register()'));
  if (!block) return [`${PAGE}: the file that init writes is not shown any more.`];
  const missing = block.code.split('\n').filter((line) => line && !out.includes(line));
  return missing.length ? [failed(block, `init does not write: ${missing.join(' / ')}`)] : [];
}

/** Each TypeScript example starts pengesa with the settings it shows. */
export async function startProblems(all: Block[]): Promise<Problem[]> {
  const started = all
    .filter(({ lang }) => lang === 'ts')
    .map(async (block) => {
      const code = block.code.includes('import ') ? block.code : IMPORT + block.code;
      const main =
        "const { register } = await import('./example.ts');\nregister?.();\nprocess.exit(0);\n";
      const files = {
        'package.json': '{"type":"module"}',
        'example.ts': code,
        'main.mjs': main,
      };
      const { code: exit, out } = await runIn(files, ['main.mjs']);
      return exit === 0 && out.startsWith('[pengesa] mode ') ? [] : [failed(block, out)];
    });
  return (await Promise.all(started)).flat();
}
