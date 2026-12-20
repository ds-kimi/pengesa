import { looksLikeCodeInjection, type Rule } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const codeRequest: Rule[] = valueRule({
  id: 'code.request',
  description: 'A request value that looks like JavaScript code injection.',
  looks: looksLikeCodeInjection,
});
