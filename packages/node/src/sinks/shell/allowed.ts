import { blockedError, count, ENGINE_RULES } from '@pengesa/core';
import { currentContext, type RequestContext } from '../../context/context.ts';
import { isQuiet } from '../../detectors/quiet.ts';
import { markSeen } from '../../runtime/hooks.ts';
import { getRuntime, type Runtime, state } from '../../runtime/runtime.ts';
import { reportSinkMatch } from '../report.ts';
import type { Programs } from './programs.ts';

/** Programs kept for `doctor`; enough to write the list from, bounded in memory. */
export const MAX_SEEN_PROGRAMS = 200;
/** Refusals kept per request. */
const MAX_KEPT = 512;
/** A client can choose a name when it runs code: a longer one is not shown whole. */
const MAX_NAME = 200;

/** Counter of the command lines that could not be read whole. */
export const UNREAD_COMMANDS = 'shell.unread';

const SEEN = 'node.shell.seen';

/** The programs started so far while a request or a job was served, for the status file. */
export function seenPrograms(): Set<string> {
  const slots = state().slots;
  let seen = slots.get(SEEN) as Set<string> | undefined;
  if (!seen) {
    seen = new Set();
    slots.set(SEEN, seen);
  }
  return seen;
}

function note(programs: readonly string[]): void {
  const seen = seenPrograms();
  for (const program of programs)
    if (seen.size < MAX_SEEN_PROGRAMS && program.length <= MAX_NAME) seen.add(program);
}

/** Why the call is not on the list, or undefined when all of it is. */
function outsideOf(list: readonly string[], programs: Exclude<Programs, null>): string | undefined {
  if (!programs)
    return 'a command line that cannot be read whole, so commands.allow does not cover it (child_process)';
  const missing = programs.filter((program) => !list.includes(program));
  if (!missing.length) return undefined;
  const names = missing.join(', ').slice(0, MAX_NAME);
  return `program ${names}, which is not on commands.allow (child_process)`;
}

function refuse(runtime: Runtime, context: RequestContext, reason: string): Error | undefined {
  context.programs ??= new Map();
  const known = context.programs;
  if (known.has(reason)) return known.get(reason);
  const finding = reportSinkMatch(runtime, context, ENGINE_RULES.shellDeny, { reason });
  const blocked = finding && blockedError(finding.ruleId, finding.reason);
  if (known.size < MAX_KEPT) known.set(reason, blocked);
  return blocked;
}

/**
 * Notes the programs a call starts for `doctor`, and checks them against
 * `commands.allow`. Returns the error to throw instead, else undefined. Outside
 * a request or job nothing is noted or refused: what an app starts for itself
 * is not what a client can make it start. An internal failure lets the call through.
 */
export function checkPrograms(read: () => Programs): Error | undefined {
  const runtime = getRuntime();
  const context = currentContext();
  if (!runtime || !context || runtime.config.mode === 'off' || isQuiet()) return undefined;
  try {
    const programs = read();
    if (programs === null) return undefined;
    if (programs) note(programs);
    else count(state(), UNREAD_COMMANDS);
    const list = runtime.config.commandsAllow;
    const reason = list && outsideOf(list, programs);
    const blocked = reason ? refuse(runtime, context, reason) : undefined;
    // The call came through the hook, although the check that counts it is not reached.
    if (blocked) markSeen('child_process');
    return blocked;
  } catch (error) {
    runtime.onError(error);
    return undefined;
  }
}
