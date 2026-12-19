import { looksLikeSqlInjection, type Rule } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const sqliRequest: Rule[] = valueRule({
  id: 'sqli.request',
  description: 'A request value that looks like SQL injection.',
  looks: looksLikeSqlInjection,
});
