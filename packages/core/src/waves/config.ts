import { isObject, parseDuration, show } from '../config/values.ts';

/** Reads `waves`: the block duration in ms, 0 when waves only report. */
export function readWaves(raw: unknown, problems: string[]): number {
  if (raw === undefined) return 0;
  if (!isObject(raw)) {
    problems.push('waves must be an object like { block: "10m" }');
    return 0;
  }
  const unknown = Object.keys(raw).filter((key) => key !== 'block');
  for (const key of unknown) problems.push(`waves: unknown option "${key}"`);
  const block = raw.block;
  if (block === undefined) return 0;
  const ms =
    typeof block === 'number' || typeof block === 'string' ? parseDuration(block) : undefined;
  if (ms !== undefined) return ms;
  problems.push(`waves.block must be milliseconds or a duration like "10m" (got ${show(block)})`);
  return 0;
}
