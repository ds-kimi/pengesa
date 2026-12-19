import { looksLikeNoSqlInjection, type Rule } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const nosqliRequest: Rule[] = valueRule({
  id: 'nosqli.request',
  description: 'A request field that carries a MongoDB operator.',
  looksAt: looksLikeNoSqlInjection,
});
