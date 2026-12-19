import { looksLikeJndiLookup, type Rule } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const jndiRequest: Rule[] = valueRule({
  id: 'jndi.request',
  description: 'A request value that holds a JNDI lookup (Log4Shell probe).',
  looks: looksLikeJndiLookup,
});
