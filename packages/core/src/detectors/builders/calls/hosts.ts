import { compileOutboundAllow, readOutbound } from '../../../outbound/index.ts';
import { defineDetector } from '../../define.ts';
import type { Detector } from '../../types.ts';
import { type BuilderOptions, declared, refuse } from '../options.ts';

export interface OnlyHostsOptions extends BuilderOptions {
  /** `'api.example.com'`, `'*.example.com'` or `'db.internal:5432'`, as in `outbound.allow`. */
  hosts: readonly string[];
}

/**
 * The routes connect to these hosts and no other. The host is compared as
 * the application asked for it, before it is resolved. Name the database
 * too: a pool may open a connection while a request is served.
 */
export function onlyHosts(options: OnlyHostsOptions): Detector<'outbound'> {
  const problems: string[] = [];
  const hosts = readOutbound({ allow: options.hosts }, problems);
  if (!hosts || problems.length)
    refuse(options.id, problems.join('; ').replaceAll('outbound.allow', 'hosts'));
  const allows = compileOutboundAllow(hosts);
  return defineDetector({
    ...declared(options, 'The server connects to a host the client chose'),
    on: 'outbound',
    check({ call: { host, port } }) {
      if (allows(host, port)) return undefined;
      const value = port === undefined ? host : `${host}:${port}`;
      return { reason: 'a host this route does not connect to', value };
    },
  });
}
