import { web } from '../../web.ts';
import type { Candidate } from '../candidates.ts';
import type { SinkMatch } from '../match.ts';

// Log4Shell (CVE-2021-44228) and its relatives: a `${jndi:...}` lookup in
// text that Log4j formats. A Node application is not the target, but the
// probe says who is scanning, and the text may be passed on to a Java
// service behind it. https://logging.apache.org/log4j/2.x/security.html

/** Nested lookups unwrapped at most this many times. */
const MAX_ROUNDS = 8;
/**
 * A lookup with no lookup inside it. `${lower:j}` and `${upper:j}` give
 * their argument; any other lookup with a default (`${env:X:-j}`, `${::-j}`)
 * gives the default when the key is missing, which the attacker arranges.
 * `${base64:...}` gives the decoded text, which may be the whole lookup.
 * The lengths are bounded so that a long run of `:-` is not tried again
 * from every position.
 */
const INNER =
  /\$\{(?:(?:lower|upper):([^${}]{0,256})|base64:([A-Za-z0-9+/=]{0,512})|[^${}]{0,64}?:-([^${}]{0,256}))\}/gi;
const LOOKUP = /\$\{\s*jndi\s*:/i;

function decoded(base64: string): string {
  try {
    return web.atob(base64);
  } catch {
    return '';
  }
}

/** `value` with the lookups that only hide letters replaced by those letters. */
function unwrap(value: string): string {
  let text = value;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const next = text.replace(INNER, (_, argument?: string, encoded?: string, fallback?: string) =>
      encoded === undefined ? String(argument ?? fallback ?? '') : decoded(encoded),
    );
    if (next === text) break;
    text = next;
  }
  return text;
}

/**
 * Says whether a string holds a JNDI lookup, written plainly or through
 * nested lookups, and why. Request layer: a match flags the request.
 */
export function looksLikeJndiLookup(value: string): string | undefined {
  if (!value.includes('${')) return undefined;
  if (LOOKUP.test(value)) return 'JNDI lookup';
  return LOOKUP.test(unwrap(value)) ? 'JNDI lookup hidden in nested lookups' : undefined;
}

/**
 * Looks for a request value with a JNDI lookup inside text about to be
 * logged or sent to another service.
 */
export function detectJndiLookup(
  text: string,
  candidates: readonly Candidate[],
): SinkMatch | undefined {
  if (!text.includes('${')) return undefined;
  for (const candidate of candidates) {
    const reason = looksLikeJndiLookup(candidate.text);
    if (reason && text.includes(candidate.text)) return { reason, candidate };
  }
  return undefined;
}
