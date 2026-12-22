// Copies what the package ships from the root of the repository, where it is kept once.
import { copyFileSync, cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
for (const file of ['LICENSE', 'README.md']) copyFileSync(`../../${file}`, file);
// Removed first: a file that was renamed or deleted must not be shipped again.
rmSync('skills', { recursive: true, force: true });
cpSync('../../skills', 'skills', { recursive: true });
