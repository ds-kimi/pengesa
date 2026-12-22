import { SINK_RULES } from '../../detect/rules.ts';
import { ENGINE_RULES } from '../rule.ts';

// The ids of the packs in `@pengesa/rules`, which core cannot import. An id is
// permanent, so the list only grows; `tests/docs.test.ts` holds it to the packs.
// Whole, and not the ids that are loaded: the pack leaves out what an installed
// version has fixed, and a setting for one of those is not a typing error.
const REQUEST_RULES: readonly string[] = [
  'code.request',
  'cve.2025-29927',
  'cve.2025-55182',
  'cve.2026-29057',
  'jndi.request',
  'nosqli.request',
  'path.request',
  'probe.cms',
  'probe.dotenv',
  'probe.scanner-agent',
  'probe.secrets',
  'probe.server-tools',
  'probe.vcs',
  'proto.pollution',
  'protocol.internal-header',
  'protocol.method-override',
  'protocol.null-byte',
  'protocol.oversized-header',
  'shell.request',
  'sqli.request',
  'ssrf.request',
  'ssti.request',
  'ua.deny',
  'xss.request',
];

/** Every rule id pengesa ships. */
export const RULE_IDS: ReadonlySet<string> = new Set([
  ...REQUEST_RULES,
  ...[...Object.values(SINK_RULES), ...Object.values(ENGINE_RULES)].map(({ id }) => id),
]);
