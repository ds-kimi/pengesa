import { looksLikePrototypePollution } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const protoPollution = valueRule({
  id: 'proto.pollution',
  description: 'A request field whose name reaches Object.prototype.',
  looksAt: looksLikePrototypePollution,
});
