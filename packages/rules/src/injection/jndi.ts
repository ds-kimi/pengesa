import { looksLikeJndiLookup } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const jndiRequest = valueRule({
  id: 'jndi.request',
  description: 'A request value that holds a JNDI lookup (Log4Shell probe).',
  looks: looksLikeJndiLookup,
});
