import { describeHook } from '@pengesa/node';
import type { StatusSnapshot } from '@pengesa/node/internal';
import type { Line } from '../output.ts';
import type { Project } from '../project/detect.ts';
import { declares } from '../project/manifest.ts';

/**
 * One line per hook, in the words of the startup line. A driver that is
 * not on disk matters only when the app declares it: then the app talks to
 * the database through a copy pengesa cannot see, and `guard()` is the fix.
 */
function hookLine(hook: StatusSnapshot['hooks'][number], project: Project): Line | undefined {
  const text = `${hook.name}: ${describeHook(hook)}`;
  const unseen = (hook.copies ?? 1) > (hook.copiesSeen ?? hook.copies ?? 1);
  if (hook.status === 'active' && unseen)
    return {
      level: 'warn',
      text: `${text}. A copy with no call is unused, or the app loads it from a path pengesa did not patch: pass its client to guard()`,
    };
  if (hook.status === 'active') return { level: 'ok', text };
  if (hook.status === 'installed') return { level: 'note', text };
  if (!declares(project.manifest, hook.name)) return undefined;
  return { level: 'warn', text: `${text}, although package.json declares it` };
}

/** What is hooked, what has seen a real call, and what ran with no request. */
export function hookLines(snapshot: StatusSnapshot, project: Project): Line[] {
  const lines = snapshot.hooks
    .map((hook) => hookLine(hook, project))
    .filter((line): line is Line => line !== undefined);
  if (lines.some((line) => line.level === 'note'))
    lines.push({
      level: 'note',
      text: 'A hook that has not seen a call is in place but unproven: use the part of the app that makes that call, then run doctor again.',
    });
  const without = snapshot.callsWithoutContext;
  if (without)
    lines.push({
      level: 'note',
      text: `${without} sink call(s) ran outside any request (startup, timers, queues) and were not checked. Run jobs that use stored user input through guardJob() and mark that input with untrusted().`,
    });
  return lines;
}
