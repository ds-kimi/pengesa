import { looksLikeSqlInjection } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const sqliRequest = valueRule({
  id: 'sqli.request',
  description: 'A request value that looks like SQL injection.',
  looks: looksLikeSqlInjection,
});
