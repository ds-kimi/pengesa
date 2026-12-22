import { defineConfig } from 'tsdown';

// Internal workspace packages are bundled in; frameworks and Node builtins
// stay external. The published package has no runtime dependencies.
// Platform is neutral so nothing Node-specific is injected into the Edge
// entries; Node code always imports builtins with the `node:` prefix.
const external = [/^node:/, 'next', /^next\//, 'express', 'fastify', 'hono', /^hono\//, 'koa'];

export default defineConfig([
  {
    entry: {
      index: 'src/index.ts',
      fetch: 'src/fetch.ts',
      stores: 'src/stores.ts',
      hono: 'src/hono.ts',
      'hono-edge': 'src/hono-edge.ts',
      'next-edge': 'src/next-edge.ts',
      next: 'src/next.ts',
      node: 'src/node.ts',
      express: 'src/express.ts',
      fastify: 'src/fastify.ts',
      koa: 'src/koa.ts',
      ai: 'src/ai.ts',
      judge: 'src/judge.ts',
    },
    format: ['esm', 'cjs'],
    platform: 'neutral',
    fixedExtension: false,
    dts: { generator: 'oxc' },
    clean: true,
    deps: { alwaysBundle: [/^@pengesa\//], neverBundle: external },
  },
  {
    entry: { cli: 'src/cli.ts' },
    format: ['esm'],
    platform: 'node',
    fixedExtension: false,
    dts: false,
    clean: false,
    deps: { alwaysBundle: [/^@pengesa\//], neverBundle: external },
    banner: { js: '#!/usr/bin/env node' },
  },
]);
