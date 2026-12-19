import { buildCandidates, detectSqlInjection, type SqlCheckOptions } from '../../src/index.ts';
import type { QueryContext } from './contexts.ts';
import { type Fingerprint, isOneToken, type Oracle, REJECTED_ESCAPE, unchanged } from './oracle.ts';

export type Outcome =
  /** Engine: structure changed. Detector: reported. */
  | 'caught'
  /** Engine: unchanged. Detector: silent. */
  | 'passed'
  /** Engine: changed. Detector: silent, and the engine reads the value as one token. */
  | 'single-token'
  /** Engine: changed. Detector: silent. A bypass. */
  | 'missed'
  /** Engine: unchanged. Detector: reported. A false positive. */
  | 'over-blocked';

export interface Case {
  context: string;
  set: string;
  value: string;
  sql: string;
  outcome: Outcome;
  engine: Fingerprint;
  reason?: string;
  /**
   * For a block the engine did not confirm: whether the engine reads the
   * value, on its own, as one constant or name.
   */
  oneToken?: boolean;
}

// What cannot be asked of the engine on its own is recognised here, with a
// pattern the tokenizer does not share: operators and punctuation, a signed
// number, the empty quoted name `""` (the engine refuses it), and a run of
// letters, digits and underscores, which is one name, one number or junk the
// engine rejects (`1a`), and never more than one token. So is a MySQL
// string with its character set introducer, which the digest marks, and a
// string with a type prefix, which fails on its type where a number stood.
const OPERATOR =
  /^(?:""|(?:_\w+|[xXbBnN])'[^'\\]*'|[-+*/<>=~!@#%^&|`?]+|[()[\],;:.]|\$\d+|[+-]\s*\d+(?:\.\d+)?|\w+)$/;

/**
 * Sorts a value the detector let through although the engine saw a change:
 * `single-token` when it is one constant, name, operator or character, which
 * the detector leaves alone by design, else `missed`.
 */
async function silentChange(oracle: Oracle, value: string): Promise<Outcome> {
  const text = value.trim();
  if (text.length < 2 || OPERATOR.test(text)) return 'single-token';
  return (await isOneToken(oracle, text)) ? 'single-token' : 'missed';
}

async function outcomeOf(
  oracle: Oracle,
  engine: Fingerprint,
  changed: boolean,
  reported: boolean,
  value: string,
): Promise<Outcome> {
  if (REJECTED_ESCAPE.includes(engine)) return reported ? 'caught' : 'passed';
  if (changed && reported) return 'caught';
  if (!changed) return reported ? 'over-blocked' : 'passed';
  return silentChange(oracle, value);
}

/** Runs one value through one context on both sides and compares. */
export async function compare(
  oracle: Oracle,
  baselines: Fingerprint[],
  context: QueryContext,
  set: string,
  value: string,
  options: SqlCheckOptions,
): Promise<Case> {
  const written = context.escape ? context.escape(value) : value;
  const sql = context.template(written);
  const engine = await oracle.fingerprint(sql);
  const candidates = buildCandidates([{ source: 'query', key: 'q', value }]);
  // `options` hold the session settings: the detector is told them, as the
  // driver hook is.
  const found = detectSqlInjection(sql, candidates, options);
  const changed = !unchanged(engine, baselines, written, context);
  const outcome = await outcomeOf(oracle, engine, changed, found !== undefined, value);
  const result: Case = { context: context.id, set, value, sql, outcome, engine };
  if (found) result.reason = found.reason;
  if (outcome === 'over-blocked') result.oneToken = await isOneToken(oracle, value.trim());
  return result;
}
