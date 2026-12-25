import { notTold } from '../../told.ts';
import { web } from '../../web.ts';
import type { ResolvedConfig } from '../types.ts';

type Idle = Pick<
  ResolvedConfig,
  'rules' | 'tenant' | 'waveBlockMs' | 'outboundAllow' | 'commandsAllow'
>;

/** Warnings for a rule that compares with a list, when there is no list. */
function listWarnings({ rules, outboundAllow, commandsAllow }: Idle): string[] {
  const out: string[] = [];
  if (rules['outbound.deny'] === 'block' && !outboundAllow)
    out.push(
      `rules["outbound.deny"] is set to 'block', but outbound.allow is not set: no connection is compared with a list. Name the hosts, such as outbound: { allow: ['api.example.com'] }.`,
    );
  if (rules['shell.deny'] === 'block' && !commandsAllow)
    out.push(
      `rules["shell.deny"] is set to 'block', but commands.allow is not set: any program may start. Name them, such as commands: { allow: ['ffmpeg'] }, or [] for none.`,
    );
  return out;
}

/** Warnings for two settings that work together, when only one of them is there. */
export function halfSetWarnings(config: Idle): string[] {
  const { rules, tenant, waveBlockMs } = config;
  const out = listWarnings(config);
  if (rules['tenant.sink'] === 'block' && !tenant)
    out.push(
      `rules["tenant.sink"] is set to 'block', but tenant is not set: no query is checked for its tenant. Name the column, such as tenant: { column: 'tenant_id' }, or the setting your row-level security reads, tenant: { setting: 'app.tenant_id' }.`,
    );
  if (waveBlockMs > 0 && rules['wave.scan'] !== 'block')
    out.push(
      `waves.block is set, but rules["wave.scan"] is not 'block': a wave is reported and its address is not refused.`,
    );
  if (rules['wave.scan'] === 'block' && !waveBlockMs)
    out.push(
      `rules["wave.scan"] is set to 'block', but waves.block is not set: one request of a wave is refused and the next ones pass. Give the time, such as waves: { block: '10m' }.`,
    );
  return out;
}

/** The settings that count or compare the client address. */
function onAddress(config: ResolvedConfig): string[] {
  const lists = {
    rateLimits: config.rateLimits.some(({ key }) => key === 'ip'),
    'deny.ips': config.denyIps.length > 0,
    restrict: config.restrict.length > 0,
  };
  return Object.entries(lists).flatMap(([name, used]) => (used ? [name] : []));
}

/**
 * Says once that a request came with no known address while settings need one:
 * on Edge without `clientIp`, or behind a proxy that connects by a Unix socket.
 * Each of them then lets the request through, whatever the mode.
 */
export function tellNoAddress(config: ResolvedConfig): void {
  const idle = onAddress(config);
  if (!idle.length) return;
  const text = `The address of a client is not known: ${idle.join(', ')} let such a request through. On Edge, or in front of a Fetch server, give the address (clientIp in the options, or the argument of check); behind a proxy, set trustProxy.`;
  for (const news of notTold([text])) web.console.error(`[pengesa] ${news}`);
}
