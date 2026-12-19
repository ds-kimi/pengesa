import type { Level } from '../rules/rule.ts';

/**
 * Rules decided at a sink. Their ids are permanent. A sink rule stays
 * `preview` until its detector has passed the outside evidence it needs.
 */
export const SINK_RULES: Readonly<Record<'sqli', { id: string; level: Level }>> = {
  sqli: { id: 'sqli.sink', level: 'preview' },
};
