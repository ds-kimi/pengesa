import { execFileSync } from 'node:child_process';
import type { NextConfig } from 'next';
import { allPosts, shownPosts } from './lib/blog/posts.ts';
import { writeFigures } from './lib/blog/syntax/figures.ts';
import { options } from './scripts/next/options.ts';

// `page.dev.tsx` is a page while developing and an ignored file in the build.
const developing = process.env.NODE_ENV === 'development';

// One moment for all the workers of a build. A given one shows the site as on another day.
if (!developing) process.env.SITE_BUILD_TIME ||= new Date().toISOString();
if (process.argv.includes('build')) process.env.SITE_DAYS = readDays();
// The types of every figure are checked, drafts too. It is also the list of `pnpm dev`, which
// may be running beside.
writeFigures(process.argv.includes('typegen') ? allPosts() : shownPosts());

/** In a process of its own: only there do the packages of the library find each other. */
function readDays(): string {
  const run = ['--import', './scripts/sources.mjs', 'scripts/next/days.ts'];
  return execFileSync(process.execPath, run, { encoding: 'utf8' });
}

const config: NextConfig = {
  ...options,
  pageExtensions: developing ? ['dev.tsx', 'tsx', 'ts'] : ['tsx', 'ts'],
};

export default config;
