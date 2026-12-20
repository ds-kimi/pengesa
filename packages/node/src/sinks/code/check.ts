import { detectCodeInjection, SINK_RULES } from '@pengesa/core';
import { candidatesOf } from '../../context/candidates.ts';
import { currentContext } from '../../context/context.ts';
import { markSeen } from '../../runtime/hooks.ts';
import { checkSinkIn } from '../check.ts';

/**
 * Checks JavaScript source about to be compiled through `hook`. Returns the
 * error to throw instead of compiling it, else undefined. Outside a request
 * it does nothing and counts nothing: validators and template engines
 * compile code at start-up all the time, and counting those calls as
 * unchecked would bury the ones that matter.
 */
export function checkCode(hook: string, code: string): Error | undefined {
  markSeen(hook);
  const context = currentContext();
  if (!context) return undefined;
  return checkSinkIn(context, {
    hook,
    counted: true,
    what: `code was compiled (${hook})`,
    detect(current) {
      const match = detectCodeInjection(code, candidatesOf(current));
      if (!match) return undefined;
      return {
        rule: SINK_RULES.code,
        match: { ...match, reason: `code injection: ${match.reason}` },
      };
    },
  });
}
