import type { Verdict } from './judge.ts';

/** What happens to the case overall: a block anywhere wins, then a flag. */
export function overall(verdict: Verdict): 'allow' | 'flag' | 'block' {
  if (verdict.request === 'block' || verdict.sink === 'block') return 'block';
  return verdict.request === 'flag' || verdict.sink === 'flag' ? 'flag' : 'allow';
}

function describe(verdict: Verdict): string {
  const where =
    verdict.sink === 'block' || (verdict.sink === 'flag' && verdict.request === 'allow')
      ? `sink ${verdict.sinkRule}`
      : `request ${verdict.requestRule}`;
  const reason = verdict.reason ? `: ${verdict.reason.slice(0, 100)}` : '';
  return `  ${verdict.case.id}  ${where}${reason}`;
}

function listing(title: string, verdicts: readonly Verdict[], limit: number): string {
  if (!verdicts.length) return '';
  const shown = verdicts.slice(0, limit).map(describe);
  const more = verdicts.length > limit ? [`  ... ${verdicts.length - limit} more (--all)`] : [];
  return `\n${title} (${verdicts.length}):\n${[...shown, ...more].join('\n')}\n`;
}

/**
 * The replay as a person reads it: what would be blocked, what would only
 * be reported, and, for cases labelled benign, every one that would not
 * pass untouched, since those are the false positives to fix first.
 */
export function formatVerdicts(verdicts: readonly Verdict[], all: boolean): string {
  const limit = all ? Number.POSITIVE_INFINITY : 20;
  const of = (kind: string) => verdicts.filter((v) => overall(v) === kind);
  const benign = verdicts.filter((v) => v.case.label === 'benign' && overall(v) !== 'allow');
  const missed = verdicts.filter((v) => v.case.label === 'attack' && overall(v) === 'allow');
  const blind = verdicts.filter((v) => v.case.sink === undefined).length;
  return [
    listing('Would be blocked', of('block'), limit),
    listing(
      "Reported only (preview rules flag; set a rule to 'block' to make it block)",
      of('flag'),
      limit,
    ),
    `\nAllowed untouched: ${of('allow').length}\n`,
    listing('Labelled benign but stopped or reported', benign, Number.POSITIVE_INFINITY),
    missed.length ? `\nLabelled attack but allowed: ${missed.length}\n` : '',
    // Without the query there is nothing to block, which is no proof that it would pass.
    blind
      ? `\nNot checked: ${blind} of ${verdicts.length} have no "sink", the query, command or path the app would build. The rules that block injections (sqli.sink, shell.sink...) look at that call, so the result above says nothing about them. Run the app in monitor mode to see those.\n`
      : '',
  ].join('');
}
