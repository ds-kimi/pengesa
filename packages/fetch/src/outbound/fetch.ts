import {
  blockedError,
  type NormalizedRequest,
  type OutboundAllow,
  SINK_RULES,
} from '@pengesa/core';
import { comparedOf } from './compare/compared.ts';
import type { SinkReporter } from './report.ts';
import { targetOf } from './target.ts';
import { verdictOf } from './verdict.ts';

/** The shape of `fetch`, without the extras some runtimes add to it. */
export type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

type Refused = { ruleId: string; reason: string } | undefined;

/** Reports the call when there is a reason to, and returns the finding that refuses it. */
function check(
  request: NormalizedRequest,
  input: string | URL | Request,
  report: SinkReporter,
  allow: OutboundAllow | undefined,
): Refused {
  const target = targetOf(input);
  const compared = comparedOf(request);
  const found = target && verdictOf(compared, target, allow);
  if (!found) return undefined;
  if (found.rule !== SINK_RULES.untracked) return report(request, found.rule, found.match);
  // Said once for a request; a refusal is given again, or a second try would go through.
  compared.untracked ??= report(request, found.rule, found.match) ?? false;
  return compared.untracked || undefined;
}

/**
 * Wraps `fetcher` so that a call to a host that a value of `request` named,
 * and that is not public, is reported and, in block mode, refused with a
 * `PENGESA_BLOCKED` error before it is sent.
 *
 * There is no DNS lookup on these runtimes, so the host is classed by its
 * text: an address, `localhost`, a metadata name. A public name that
 * resolves to a private address, and a redirect to one, are not caught here
 * (see docs/limits.md); on Node the connect-level check covers both.
 * With `allow` (from `outbound.allow`), a host missing from it is reported
 * under `outbound.deny`, and refused when that rule blocks.
 */
export function guardFetch(
  fetcher: Fetch,
  request: () => NormalizedRequest | Promise<NormalizedRequest>,
  report: SinkReporter,
  allow: OutboundAllow | undefined,
  onError: (error: unknown) => void,
): Fetch {
  return async (input, init) => {
    // `fetch` reads its arguments when it is called. An application that sets the
    // next page on one `URL` for each call must not get the last page every time.
    const asked = input instanceof URL ? new URL(input) : input;
    let blocked: Refused;
    try {
      const known = request();
      // Nor may `init` change meanwhile: no wait when the request has been read.
      const normalized = known instanceof Promise ? await known : known;
      blocked = check(normalized, asked, report, allow);
    } catch (error) {
      onError(error);
    }
    if (blocked) throw blockedError(blocked.ruleId, blocked.reason);
    return fetcher(asked, init);
  };
}
