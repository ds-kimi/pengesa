// Copies what the package ships from the root of the repository, where it is kept once.
import { copyFileSync, cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
copyFileSync('../../LICENSE', 'LICENSE');
// npm resolves relative URLs from this package's directory, but the README is
// written for the root, so the shipped copy carries absolute ones.
const readme = readFileSync('../../README.md', 'utf8').replace(
  /(\]\(|\b(?:src|srcset|href)=")(?![a-z][a-z\d+.-]*:|\/\/|#)(?:\.\/)?([^)"\s]+)/gi,
  (_, before, path) => {
    const base = /\.(?:svg|png|gif|jpe?g|webp)$/i.test(path)
      ? 'https://raw.githubusercontent.com/ds-kimi/pengesa/HEAD'
      : 'https://github.com/ds-kimi/pengesa/blob/HEAD';
    return `${before}${base}/${path}`;
  },
);
writeFileSync('README.md', readme);
// Removed first: a file that was renamed or deleted must not be shipped again.
rmSync('skills', { recursive: true, force: true });
cpSync('../../skills', 'skills', { recursive: true });
