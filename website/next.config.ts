import { join } from 'node:path';
import type { NextConfig } from 'next';

// The site compiles the detector from `packages/core/src/detect`, one level up, and
// Turbopack refuses to resolve a file outside its root.
const repository = join(import.meta.dirname, '..');

const config: NextConfig = {
  output: 'export',
  reactStrictMode: true,
  turbopack: { root: repository },
  outputFileTracingRoot: repository,
  images: { unoptimized: true },
};

export default config;
