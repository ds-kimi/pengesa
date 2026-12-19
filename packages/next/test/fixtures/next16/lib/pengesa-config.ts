import type { PengesaConfig } from 'pengesa/next';

// The mode comes from the environment so the same build can be run in block
// mode and in monitor mode. The sink rules and the request rules the tests
// rely on are preview rules: block mode alone does not make them block, so
// each is set to `block` by name.
const BLOCKING = [
  'sqli.sink',
  'shell.sink',
  'path.sink',
  'ssrf.sink',
  'protocol.internal-header',
  'cve.2025-29927',
  'probe.dotenv',
];

export function fixtureConfig(): PengesaConfig {
  const block = process.env.FIXTURE_MODE === 'block';
  return {
    mode: block ? 'block' : 'monitor',
    rules: block ? Object.fromEntries(BLOCKING.map((id) => [id, 'block' as const])) : {},
    // The tests send `x-forwarded-for` to tell clients apart for rate limits.
    trustProxy: true,
  };
}
