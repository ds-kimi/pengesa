import { looksLikeXss } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const xssRequest = valueRule({
  id: 'xss.request',
  description: 'A request value that looks like cross-site scripting.',
  looks: looksLikeXss,
});
