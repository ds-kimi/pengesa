import { join } from 'node:path';
import type { NextConfig } from 'next';

// The site compiles the detector from `packages/core/src/detect`, one level up, and
// Turbopack refuses to resolve a file outside its root.
const repository = join(import.meta.dirname, '../../..');

/** What the empty page that the budget starts from is built with too: it has no article to read. */
export const options: NextConfig = {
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
