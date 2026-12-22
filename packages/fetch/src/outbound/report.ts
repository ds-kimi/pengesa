import {
  clientIp,
  compileAllow,
  createEvent,
  decide,
  type EventSink,
  emitEvent,
  type Finding,
  isSkipped,
  type NormalizedRequest,
  parseIp,
  pathReadings,
  type ResolvedConfig,
  type RuleMatch,
  toFinding,
} from '@pengesa/core';

/** Turns a match at a sink into a finding, reports it, and says whether it blocks. */
export type SinkReporter = (
  request: NormalizedRequest,
  rule: Pick<Finding, 'level'> & { id: string },
  match: RuleMatch,
) => Finding | undefined;

/**
 * The Fetch counterpart of the sink report on Node: the allow list and the
 * rule settings decide, the event goes to the same sinks as the request
 * layer's. Returns the finding only when the call must not happen.
 */
export function createReporter(
  config: ResolvedConfig,
  sinks: readonly EventSink[],
  onError: (error: unknown) => void,
): SinkReporter {
  const allow = compileAllow(config.allow);
  return (request, rule, match) => {
    const ip = clientIp(request, config.trustProxy);
    const skips = allow(pathReadings(request.rawPath), ip === undefined ? null : parseIp(ip));
    if (isSkipped(skips, rule.id)) return undefined;
    const finding = toFinding(config, rule, match);
    if (!finding) return undefined;
    const event = createEvent(decide([finding], { ip }), request, config.mode);
    void emitEvent(sinks, event, (sink, error) =>
      onError(new Error(`sink ${sink}: ${String(error)}`)),
    );
    return finding.action === 'block' ? finding : undefined;
  };
}
