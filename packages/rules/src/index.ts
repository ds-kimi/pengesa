import { type Rule, VERSION } from '@pengesa/core';
import { uaDeny } from './agents/ua-deny.ts';
import { cveRules, type Versions } from './cve/index.ts';
import { jndiRequest } from './injection/jndi.ts';
import { nosqliRequest } from './injection/nosqli.ts';
import { shellRequest } from './injection/shell.ts';
import { sqliRequest } from './injection/sqli.ts';
import { sstiRequest } from './injection/ssti.ts';
import { probeRules } from './probe/index.ts';
import { protocolRules } from './protocol/index.ts';
import { codeRequest } from './web/code.ts';
import { pathRequest } from './web/path.ts';
import { protoPollution } from './web/proto.ts';
import { ssrfRequest } from './web/ssrf.ts';
import { xssRequest } from './web/xss.ts';

/** Name of this part of pengesa, as shown by `pengesa doctor`. */
export const part: string = 'rules';

/** Version of the engine this part was built with. */
export const engineVersion: string = VERSION;

/**
 * Request-layer rules that look for the shape of an injection in each
 * request value. All of them are `preview`: they flag, and the sink layer
 * decides.
 */
export const injectionRules: readonly Rule[] = [
  ...sqliRequest,
  ...shellRequest,
  ...codeRequest,
  ...nosqliRequest,
  ...sstiRequest,
  ...jndiRequest,
  ...xssRequest,
  ...pathRequest,
  ...protoPollution,
  ...ssrfRequest,
];

/**
 * The default pack for an application whose framework versions are known:
 * the rule for a vulnerability that the installed version has fixed is
 * left out.
 */
export function rulesFor(versions: Versions = {}): Rule[] {
  return [uaDeny, ...cveRules(versions), ...protocolRules, ...probeRules, ...injectionRules];
}

/**
 * The default pack for a server that is not Next.js (Express, Fastify,
 * Hono): the Next and React CVE rules and the rule on Next's internal
 * headers are left out. Those headers and exploit shapes are instructions
 * only to Next; elsewhere they would be flags about nothing.
 */
export const serverRules: readonly Rule[] = [
  uaDeny,
  ...protocolRules.filter((rule) => rule.id !== 'protocol.internal-header'),
  ...probeRules,
  ...injectionRules,
];

/** The rules a default installation runs when it knows no versions. */
export const defaultRules: readonly Rule[] = rulesFor();

export { AGENT_GROUPS } from './agents/groups.ts';
export { uaDeny } from './agents/ua-deny.ts';
export {
  cveRules,
  type FlightScanner,
  type FlightScanOptions,
  flightScanner,
  knownVulnerabilities,
  type Versions,
  type Vulnerability,
} from './cve/index.ts';
export { probeRules } from './probe/index.ts';
export { protocolRules } from './protocol/index.ts';
export { type ValueRuleSpec, valueRule } from './value-rule.ts';
