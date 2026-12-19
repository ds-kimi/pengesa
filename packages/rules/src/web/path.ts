import { looksLikePathTraversal } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const pathRequest = valueRule({
  id: 'path.request',
  description: 'A request value that looks like path traversal.',
  looks: looksLikePathTraversal,
});
