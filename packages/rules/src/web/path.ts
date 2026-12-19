import { looksLikePathTraversal, type Rule } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const pathRequest: Rule[] = valueRule({
  id: 'path.request',
  description: 'A request value that looks like path traversal.',
  looks: looksLikePathTraversal,
});
