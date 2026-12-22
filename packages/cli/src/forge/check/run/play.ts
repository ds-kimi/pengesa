import {
  compileDetectors,
  type Detector,
  type Detectors,
  normalizeRequest,
  runDetectors,
  type Subject,
} from '@pengesa/core';
import type { Move } from './moves/moves.ts';

/** What a detector said about one move. */
export interface Hit {
  id: string;
  reason: string;
  /** Reported at most, never blocked. */
  unsure: boolean;
  /** Which move it was. */
  at: number;
}

export interface Played {
  hits: Hit[];
  /** The first error of a check; in an app the call would have gone through. */
  error?: string;
  /** False when no detector was asked: the route is not one of theirs. */
  asked: boolean;
}

/** True when a detector of `kind` runs where this move takes place. */
function isAsked(detectors: Detectors, { made }: Move, { request, job }: Subject): boolean {
  const list = [...(detectors.get('request') ?? []), ...((made && detectors.get(made.kind)) ?? [])];
  return list.some(({ matches }) => matches(request.method, request.path, job));
}

/**
 * Shows `moves` in order to detectors that remember nothing yet, as an
 * application that has just started would. Nothing is stopped at the first
 * hit, so that each one is listed.
 */
export function play(list: readonly Detector[], moves: readonly Move[]): Played {
  const played: Played = { hits: [], asked: false };
  let now = Date.UTC(2026, 0, 1);
  const detectors = compileDetectors(list, {
    config: { rules: {} },
    now: () => now,
    onError: (error) => {
      played.error ??= error instanceof Error ? error.message : String(error);
    },
  });
  if (!detectors) return played;
  moves.forEach((move, at) => {
    now += move.after;
    const { request: raw, job, user, tenant, made } = move;
    const subject = { request: normalizeRequest(raw), job, ip: raw.socketIp, user, tenant };
    played.asked ||= isAsked(detectors, move, subject);
    const note = ({ rule, match, unsure }: Parameters<Parameters<typeof runDetectors>[4]>[0]) => {
      played.hits.push({ id: rule.id, reason: match.reason, unsure, at });
      return undefined;
    };
    // As in the application: the request is looked at before `setUser` and `setTenant`.
    const early = { ...subject, user: undefined, tenant: undefined };
    if (!job) runDetectors(detectors, 'request', undefined, early, note);
    if (made && made.kind !== 'request')
      runDetectors(detectors, made.kind, made.call, subject, note);
  });
  return played;
}
