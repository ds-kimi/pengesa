import type { Attempt } from './attempts.ts';
import type { Outcome } from './play.ts';

/** What the four ways to run the app did with one attempt. */
export type Row = Record<'off' | 'monitor' | 'alone' | 'named', Outcome>;

/** The rules that reported or refused it. `wave.scan` counts the attempts before this one. */
export function rulesOf({ events }: Outcome, action?: 'block'): string[] {
  const found = events.flatMap(({ findings }) => findings);
  const ids = found.filter((f) => !action || f.action === action).map(({ ruleId }) => ruleId);
  return [...new Set(ids)].filter((id) => id !== 'wave.scan').sort();
}

export const refused = ({ status }: Outcome): boolean => status === 403 || status === 429;

export const harmed = ({ harm }: Attempt, outcome: Outcome): boolean =>
  Boolean(harm?.test(outcome.body)) && !refused(outcome);

/** One line of the table in `docs/first-attacks.md`. */
export function line(attempt: Attempt, { off, monitor, named }: Row): string {
  const code = (ids: string[]) => ids.map((id) => `\`${id}\``).join(', ');
  const reported = code(rulesOf(monitor));
  const works = harmed(attempt, off);
  const quiet = works ? '**silent**' : '';
  const end = refused(named)
    ? `blocked, ${code(rulesOf(named, 'block'))}`
    : works
      ? '**works**'
      : '';
  const name = attempt.name.replaceAll('|', '\\|');
  return `| ${[name, works ? 'yes' : 'no', reported || quiet, end].join(' | ')} |`.replaceAll(
    '  |',
    ' |',
  );
}
