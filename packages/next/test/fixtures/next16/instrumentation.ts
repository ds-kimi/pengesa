import { register as pengesa } from 'pengesa/next';

// The mode comes from the environment so the same build can be run in block
// mode and in monitor mode. The sink rules are preview rules: block mode
// alone does not make them block, so each is set to `block` by name.
// `FIXTURE_FS=off` leaves the `fs` hook out, to measure what it costs.
const SINK_RULES = ['sqli.sink', 'shell.sink', 'path.sink', 'ssrf.sink'];

export function register() {
  const block = process.env.FIXTURE_MODE === 'block';
  pengesa(
    {
      mode: block ? 'block' : 'monitor',
      rules: block ? Object.fromEntries(SINK_RULES.map((id) => [id, 'block' as const])) : {},
    },
    { hooks: { fs: process.env.FIXTURE_FS !== 'off' } },
  );
}
