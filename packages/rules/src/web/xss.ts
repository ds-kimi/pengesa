import { looksLikeXss, type Rule } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const xssRequest: Rule[] = valueRule({
  id: 'xss.request',
  description: 'A request value that looks like cross-site scripting.',
  looks: looksLikeXss,
});
