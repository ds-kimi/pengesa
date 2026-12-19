import type { PengesaConfig } from 'pengesa/next';

// The rules that guard the calls this shop gets wrong are previews: block
// mode alone only reports them. An app turns each one on by name once its
// reports look right, and that is what block mode does here. Setting a rule
// to `block` blocks even in monitor mode, so they are listed in block mode
// only.
const REVIEWED = ['sqli.sink', 'shell.sink', 'path.sink', 'ssrf.sink', 'probe.secrets'];

/**
 * `DEMO_MODE` picks monitor (the default) or block for one run of the same
 * build. Off is not a mode here: it is the kill switch, `PENGESA_MODE=off`.
 */
export function shopConfig(): PengesaConfig {
  const block = process.env.DEMO_MODE === 'block';
  return {
    mode: block ? 'block' : 'monitor',
    rules: block ? Object.fromEntries(REVIEWED.map((id) => [id, 'block' as const])) : {},
    // Five wrong passwords a minute is a lot for a person and nothing for a
    // script. The rate limit rule is stable, so block mode enforces it.
    rateLimits: [{ id: 'login', path: '/api/login', methods: ['POST'], limit: 5, window: '1m' }],
  };
}
