import { plural } from '../map/output/words.ts';
import { LOCK_FILE } from './lock.ts';
import type { Watched } from './watched.ts';

const PAD = ' '.repeat(13);
/**
 * A name that means itself between double quotes in every shell. Any other is
 * not put in a command to copy: a route of a cloned repository can hold `$(…)`.
 */
const PLAIN = /^[\p{L}\p{N} \-_/:.,*@+~=;()[\]{}&|<>?#']+$/u;

function block({ id, kind, what, ways, detectors }: Watched): string {
  const [way] = ways;
  const answer = detectors.length
    ? `watched by ${detectors.join(', ')}`
    : 'no detector names it and nobody said it needs none';
  return [
    `    ${kind.padEnd(8)} ${`${id}  `.padEnd(42)}${way ? `${way.file}:${way.line}` : ''}`,
    ...what.map((line) => `${PAD}${line}`),
    `${PAD}${answer}`,
  ].join('\n');
}

/** The ways in that are new or changed, and how to answer for those nobody watches. */
export function changedText(changes: readonly Watched[]): string {
  if (!changes.length) return `  Nothing new since ${LOCK_FILE}\n`;
  const open = changes.filter(({ detectors }) => !detectors.length);
  const parts = [
    `  ${plural(changes.length, 'way')} in new or changed since ${LOCK_FILE}\n`,
    ...changes.map((change) => `${block(change)}\n`),
  ];
  if (open.length) {
    const name = open.find(({ id }) => PLAIN.test(id))?.id ?? '<way in>';
    parts.push(
      `  ${open.length} to answer. Most need no detector; say so with the reason:\n`,
      `    pengesa forge map --none "${name}" --reason "..."\n`,
    );
  }
  return parts.join('\n');
}

/** What to do about checks that were named after the lock was made; nothing when it holds them all. */
export function unlockedText(names: readonly string[]): string {
  if (!names.length) return '';
  return `
  ${LOCK_FILE} was made before these checks were named: ${names.join(', ')}
  Run pengesa forge map --lock, or nothing tells you when one of them goes.
`;
}

export interface ChangeJson extends Omit<Watched, 'ways'> {
  answered: boolean;
  /** `file:line` of each way in with this id. */
  at: string[];
}

/** The same for a script. */
export function changedJson(changes: readonly Watched[]): ChangeJson[] {
  return changes.map(({ id, kind, what, ways, detectors }) => ({
    ...{ id, kind, what, detectors, answered: detectors.length > 0 },
    at: ways.map(({ file, line }) => `${file}:${line}`),
  }));
}
