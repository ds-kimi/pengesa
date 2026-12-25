import { detectorStates } from '@pengesa/core';
import { seenHosts } from '../../sinks/outbound/allowed.ts';
import { seenPrograms, UNREAD_COMMANDS } from '../../sinks/shell/allowed.ts';
import { protectionReport } from '../../tenant/protection/tell/report.ts';
import { routeList } from '../routes/record.ts';
import { getRuntime, state } from '../runtime.ts';
import type { StatusSnapshot } from './snapshot.ts';

/** The part of the snapshot that changes while the application runs. */
export type Live = Pick<
  StatusSnapshot,
  | 'hooks'
  | 'callsWithoutContext'
  | 'requests'
  | 'named'
  | 'outboundHosts'
  | 'programs'
  | 'unreadCommands'
  | 'routes'
  | 'detectors'
  | 'requestRules'
  | 'protection'
>;

/** What the running application counted so far. */
export function live(): Live {
  const { hooks, counters } = state();
  const cut = counters.get('request.cut');
  const unread = counters.get(UNREAD_COMMANDS);
  const protection = protectionReport();
  return {
    hooks: [...hooks.values()].map((hook) => ({ ...hook })),
    callsWithoutContext: counters.get('sink.no-context') ?? 0,
    requests: {
      seen: counters.get('request.seen') ?? 0,
      forwarded: counters.get('request.forwarded') ?? 0,
      ...(cut && { cut }),
    },
    named: {
      users: counters.get('user.named') ?? 0,
      tenants: counters.get('tenant.named') ?? 0,
    },
    outboundHosts: [...seenHosts()],
    programs: [...seenPrograms()],
    ...(unread && { unreadCommands: unread }),
    routes: routeList(),
    detectors: detectorStates(getRuntime()?.detectors),
    ...(protection && { protection }),
    requestRules: getRuntime()?.requestRules ?? 0,
  };
}
