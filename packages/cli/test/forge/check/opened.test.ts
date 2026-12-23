import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { project } from '../../support/project.ts';
import { cases, OWNER, PENGESA } from './app.ts';

const BIN = fileURLToPath(new URL('../../../src/bin.ts', import.meta.url));
const RAN = "import { writeFileSync } from 'node:fs';\nwriteFileSync('ran', '');\n";

const NAMES: [spec: string, clean: string, dirty?: string][] = [
  ['./lib/b.ts ', 'lib/b.ts ', 'lib/b.ts'],
  ['./lib/\tb.ts', 'lib/\tb.ts', 'lib/b.ts'],
  ['./lib/b/', 'lib/b.ts', 'lib/b/index.ts'],
  ['./lib/b', 'lib/b.ts'],
];
/** Windows has no file with a tab in its name. */
const canBe = (name: string) => process.platform !== 'win32' || !name.includes('\t');

// In a process of its own: here the test runner opens the files, and not Node.
it.runIf(process.features.typescript).each(NAMES.filter(([, clean]) => canBe(clean)))(
  'runs no file but the one it read for %j',
  (spec, clean, dirty) => {
    const root = project({
      ...PENGESA,
      'pengesa/detectors/a.ts': `import '${spec}';\n${OWNER}`,
      'pengesa/detectors/a.cases.ts': cases('a'),
      [`pengesa/detectors/${clean}`]: 'export const a = 1;\n',
      ...(dirty && { [`pengesa/detectors/${dirty}`]: RAN }),
    });
    const { stdout } = spawnSync(process.execPath, [BIN, 'forge', 'check'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(stdout).toContain(dirty ? 'opens a file that was not read' : '1 proved');
    expect(existsSync(join(root, 'ran'))).toBe(false);
  },
);
