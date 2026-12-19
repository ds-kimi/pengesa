import { type Rule, VERSION } from '@pengesa/core';
import { jndiRequest } from './injection/jndi.ts';
import { nosqliRequest } from './injection/nosqli.ts';
import { shellRequest } from './injection/shell.ts';
import { sqliRequest } from './injection/sqli.ts';
import { sstiRequest } from './injection/ssti.ts';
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
  ...nosqliRequest,
  ...sstiRequest,
  ...jndiRequest,
  ...xssRequest,
  ...pathRequest,
  ...protoPollution,
  ...ssrfRequest,
];

/** The rules a default installation runs. */
export const defaultRules: readonly Rule[] = [...injectionRules];

export { type ValueRuleSpec, valueRule } from './value-rule.ts';
