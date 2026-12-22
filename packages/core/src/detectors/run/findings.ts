import type { NormalizedRequest } from '../../request/types.ts';
import { isSkipped } from '../../rules/allow.ts';
import type { Finding } from '../../rules/decision.ts';
import { type EvaluateOptions, toFinding } from '../../rules/evaluate.ts';
import type { Detectors } from './compile.ts';
import { runDetectors } from './run.ts';

/**
 * Runs the application's `request` detectors into `findings`, until one
 * blocks, within the time budget the rules left.
 */
export function detectorFindings(
  detectors: Detectors | undefined,
  request: NormalizedRequest,
  ip: string | undefined,
  { config, skips, overBudget }: EvaluateOptions,
  findings: Finding[],
): void {
  if (!detectors || findings.some((finding) => finding.action === 'block')) return;
  const subject = { request, ip, user: undefined, tenant: undefined };
  runDetectors(
    detectors,
    'request',
    undefined,
    subject,
    ({ rule, match, unsure }) => {
      const found = isSkipped(skips, rule.id) ? undefined : toFinding(config, rule, match);
      if (!found) return false;
      findings.push(unsure ? { ...found, action: 'flag', wouldBlock: false } : found);
      return !unsure && found.action === 'block';
    },
    overBudget,
  );
}

/** Says at startup which detectors have nothing to run on without Node's hooks. */
export function warnUnhooked(
  detectors: Detectors | undefined,
  onError: (e: unknown) => void,
): void {
  const idle = [...(detectors ?? [])].filter(([kind]) => kind !== 'request');
  const ids = idle.flatMap(([, list]) => list.map((compiled) => compiled.detector.id));
  if (!ids.length) return;
  onError(new Error(`not run here, only where install() hooks Node: detectors ${ids.join(', ')}`));
}
