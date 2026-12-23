import {
  type Candidate,
  detectArgumentInjection,
  detectShellInjection,
  type ShellCall,
  SINK_RULES,
  type SinkMatch,
} from '@pengesa/core';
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

/** All that is started, for a first look at which values it may hold. */
function textOf(started: Started): string {
  const words = 'line' in started ? [started.line, ...(started.before ?? [])] : started.args;
  return words.join('\n');
}

/** The request value that changes what is started, and the kind of attack it is. */
function injectionIn(started: Started, candidates: readonly Candidate[]): SinkMatch | undefined {
  const args = 'line' in started ? started.before : started.args;
  const shell = 'line' in started ? detectShellInjection(started.line, candidates) : undefined;
  if (shell) return { ...shell, reason: `shell injection: ${shell.reason}` };
  const option = args && detectArgumentInjection(args, candidates);
  return option && { ...option, reason: `argument injection: ${option.reason}` };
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
    argument: { text: textOf(started), how: 'written' },
    detect(_context, candidates) {
      const match = injectionIn(started, candidates);
      return match && { rule: SINK_RULES.shell, match };
    },
  });
  return injected ?? refuseCall(currentContext(), 'shell', HOOK, () => shellCall(started));
}
