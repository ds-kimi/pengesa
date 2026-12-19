import node from '@astrojs/node';
import { defineConfig } from 'astro/config';

// Middleware runs on requests only when pages are rendered on demand; a
// prerendered page is a file the server hands out without running it.
export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  telemetry: false,
});
