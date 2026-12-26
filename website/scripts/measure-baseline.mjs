// Weighs the scripts of an empty page, so that the budget of the home page counts what
// the site adds and not what Next ships. Run it again after each update of Next.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipBytes, scriptsIn } from './budgets/scripts.mjs';

const site = join(import.meta.dirname, '..');
// Inside the site, because Next has to resolve from its node_modules.
const folder = join(site, '.baseline');

const LAYOUT = `export default function Layout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
`;
const PAGE = 'export default function Page() {\n  return <p>Empty</p>;\n}\n';

// The same options as the site, so that only its content makes a difference.
const CONFIG = `import { options } from '../scripts/next/options.ts';
export default options;
`;

try {
  mkdirSync(join(folder, 'app'), { recursive: true });
  writeFileSync(join(folder, 'app/layout.jsx'), LAYOUT);
  writeFileSync(join(folder, 'app/page.jsx'), PAGE);
  writeFileSync(join(folder, 'package.json'), '{ "private": true, "type": "module" }\n');
  writeFileSync(join(folder, 'next.config.ts'), CONFIG);
  // Not `.bin/next`: on Windows that is a script for a shell, which Node does not start.
  const next = join(site, 'node_modules/next/dist/bin/next');
  execFileSync(process.execPath, [next, 'build'], { cwd: folder, stdio: 'inherit' });

  const out = join(folder, 'out');
  const scriptBytes = gzipBytes(out, scriptsIn(readFileSync(join(out, 'index.html'), 'utf8')));
  const { dependencies } = JSON.parse(readFileSync(join(site, 'package.json'), 'utf8'));
  const baseline = { next: dependencies.next, scriptBytes };
  writeFileSync(
    join(site, 'scripts/budgets/baseline.json'),
    `${JSON.stringify(baseline, null, 2)}\n`,
  );
  console.log(`Empty page: ${(scriptBytes / 1024).toFixed(1)} kB gzip of JavaScript`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
