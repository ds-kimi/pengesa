import type { Reviewer, ReviewHost } from '@pengesa/core';
import { Groups } from './memory/groups.ts';
import { connectModel } from './model/connect.ts';
import { type JudgeOptions, readOptions } from './options.ts';
import { createReviewing, review } from './review.ts';

/**
 * A reviewer that asks a language model about clients the rules reported
 * several times without blocking them:
 *
 *     pengesa({ rules: { 'judge.hold': 'block' } }, { reviewer: judge() });
 *
 * It is asked in the background and never about a request nobody reported.
 * It can only have the client it read about held for a while; with no
 * answer, a bad one or no budget left, nothing happens. Throws
 * `PENGESA_CONFIG` for an invalid option or when no provider is set up.
 */
export function judge(options: JudgeOptions = {}): Reviewer {
  const settings = readOptions(options);
  const reviewing = createReviewing(settings, connectModel(options, settings.timeoutMs));
  const groups = new Groups(settings.windowMs, settings.minReports);
  let host: ReviewHost | undefined;
  return {
    name: 'judge',
    wait: settings.wait,
    start(given) {
      host = given;
    },
    observe(client, event) {
      if (!host) return;
      const known = groups.get(client, host.now());
      if (known && known.heldUntil > host.now()) return;
      const group = groups.add(client, event, host.now());
      if (group.fresh >= group.needed) void review(reviewing, host, group);
    },
    async decide(client) {
      const group = host && groups.get(client, host.now());
      // Everything it did has been read already: asking again tells nothing new.
      if (!host || !group || (!group.asking && !group.fresh)) return;
      await review(reviewing, host, group);
    },
  };
}
