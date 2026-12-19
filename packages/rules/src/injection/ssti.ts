import { looksLikeTemplateInjection, type Rule } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const sstiRequest: Rule[] = valueRule({
  id: 'ssti.request',
  description: 'A request value that holds a template expression.',
  looks: looksLikeTemplateInjection,
});
