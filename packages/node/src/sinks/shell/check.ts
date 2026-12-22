import {
  detectArgumentInjection,
  detectShellInjection,
  type ShellCall,
  SINK_RULES,
} from '@pengesa/core';
import { candidatesOf } from '../../context/candidates.ts';
import { currentContext } from '../../context/context.ts';
import { refuseCall } from '../../detectors/call.ts';
import { checkSink } from '../check.ts';
import type { Started } from './command.ts';

const HOOK = 'child_process';

/** The call as detectors see it. */
function shellCall(started: Started): ShellCall {
  if ('line' in started) return { command: started.line, args: [], shell: true };
  return { command: started.file ?? '', args: started.args, shell: false };
}

/**
 * Checks what a `child_process` call is about to start. Returns the error
 * to throw instead of starting it, else undefined.
 */
export function checkStarted(started: Started | undefined): Error | undefined {
  if (!started) return undefined;
  const injected = checkSink({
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
  return injected ?? refuseCall(currentContext(), 'shell', HOOK, () => shellCall(started));
}
