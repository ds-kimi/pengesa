import { looksLikeNoSqlInjection } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const nosqliRequest = valueRule({
  id: 'nosqli.request',
  description: 'A request field that carries a MongoDB operator.',
  looksAt: looksLikeNoSqlInjection,
});
