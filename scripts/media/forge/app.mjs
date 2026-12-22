// The app of docs/guides/forge.md in a temporary folder, ready to run.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { walkthrough } from './page.mjs';

// The map tells the framework from the dependencies.
const MANIFEST = { name: 'invoices', type: 'module', dependencies: { express: '*', pengesa: '*' } };

/** The built package and the Express of the workspace, in place of an install from npm. */
function link(repo, dir) {
  const own = join(repo, 'packages', 'pengesa');
  const modules = join(dir, 'node_modules');
  mkdirSync(join(modules, '.bin'), { recursive: true });
  symlinkSync(own, join(modules, 'pengesa'));
  symlinkSync(join(own, 'node_modules', 'express'), join(modules, 'express'));
  symlinkSync(join(own, 'dist', 'cli.js'), join(modules, '.bin', 'pengesa'));
}

/** Writes the app; returns its folder, the states of server.js and the files to add. The caller deletes it. */
export function writeApp(repo) {
  const dir = mkdtempSync(join(tmpdir(), 'pengesa-media-'));
  const write = (path, text) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    // The page names each file in a first comment line that a reader does not copy.
    writeFileSync(join(dir, path), text.replace(`// ${path}\n`, ''));
  };
  write('package.json', JSON.stringify(MANIFEST));
  link(repo, dir);
  return { dir, write, ...walkthrough(repo) };
}
