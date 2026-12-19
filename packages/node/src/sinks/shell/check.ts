import { detectArgumentInjection, detectShellInjection, SINK_RULES } from '@pengesa/core';
import { candidatesOf } from '../../context/candidates.ts';
import { checkSink } from '../check.ts';
import type { Started } from './command.ts';

const HOOK = 'child_process';

/**
 * Checks what a `child_process` call is about to start. Returns the error
 * to throw instead of starting it, else undefined.
 */
export function checkStarted(started: Started): Error | undefined {
  if (!started) return undefined;
  return checkSink({
    hook: HOOK,
    what: 'a command ran (child_process)',
    detect(context) {
      const candidates = candidatesOf(context);
      const match =
        'line' in started
          ? detectShellInjection(started.line, candidates)
          : detectArgumentInjection(started.args, candidates);
      if (!match) return undefined;
      const kind = 'line' in started ? 'shell injection' : 'argument injection';
      return { rule: SINK_RULES.shell, match: { ...match, reason: `${kind}: ${match.reason}` } };
    },
  });
}
