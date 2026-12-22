import { join } from 'node:path';
import type { NextConfig } from 'next';
import { allPosts, shownPosts } from './lib/blog/posts.ts';
import { writeFigures } from './lib/blog/syntax/figures.ts';

// The site compiles the detector from `packages/core/src/detect`, one level up, and
// Turbopack refuses to resolve a file outside its root.
const repository = join(import.meta.dirname, '..');

// `page.dev.tsx` is a page while developing and an ignored file in the build.
const developing = process.env.NODE_ENV === 'development';

// One moment for all the workers of a build. A given one shows the site as on another day.
if (!developing) process.env.SITE_BUILD_TIME ||= new Date().toISOString();
// The types of every figure are checked, drafts too. It is also the list of `pnpm dev`, which
// may be running beside.
writeFigures(process.argv.includes('typegen') ? allPosts() : shownPosts());

const config: NextConfig = {
  pageExtensions: developing ? ['dev.tsx', 'tsx', 'ts'] : ['tsx', 'ts'],
  output: 'export',
  // `next dev` would write its own AGENTS.md here: the one of the repository is enough.
  agentRules: false,
  experimental: { agentUpgrade: false },
  reactStrictMode: true,
  turbopack: {
    root: repository,
    // The packages import each other by name, and are not installed here.
    resolveAlias: { '@pengesa/core': '../packages/core/src/index.ts' },
  },
  outputFileTracingRoot: repository,
  images: { unoptimized: true },
};

export default config;
