import type { NextConfig } from 'next';

// `cacheComponents` is what `create-next-app` turns on, so the fixture has it
// too; `FIXTURE_CACHE=off` at build time gives the other half of the apps.
const config: NextConfig = { cacheComponents: process.env.FIXTURE_CACHE !== 'off' };

export default config;
