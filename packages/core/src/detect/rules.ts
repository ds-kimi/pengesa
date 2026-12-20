import type { Level } from '../rules/rule.ts';

type SinkRule = 'sqli' | 'untracked' | 'shell' | 'path' | 'nosqli' | 'ssrf' | 'code' | 'tenant';

/**
 * Rules decided at a sink. Their ids are permanent. A sink rule stays
 * `preview` until its detector has passed the outside evidence it needs.
 */
export const SINK_RULES: Readonly<Record<SinkRule, { id: string; level: Level }>> = {
  sqli: { id: 'sqli.sink', level: 'preview' },
  /**
   * A query ran for a request that carried more input than is tracked (a
   * body over the size cap, or more fields than are kept). The values past
   * the cap were not compared with the query, so the request is reported:
   * padding a request is the cheapest way around a sink check.
   */
  untracked: { id: 'input.untracked', level: 'preview' },
  shell: { id: 'shell.sink', level: 'preview' },
  path: { id: 'path.sink', level: 'preview' },
  nosqli: { id: 'nosqli.sink', level: 'preview' },
  ssrf: { id: 'ssrf.sink', level: 'preview' },
  code: { id: 'code.sink', level: 'preview' },
  /**
   * A query in a request with a tenant set does not filter on that tenant
   * (an IDOR). Reported only, never blocked, when the query is too complex
   * to read.
   */
  tenant: { id: 'tenant.sink', level: 'preview' },
};
