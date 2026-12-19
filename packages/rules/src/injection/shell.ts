import { looksLikeShellInjection } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const shellRequest = valueRule({
  id: 'shell.request',
  description: 'A request value that looks like shell command injection.',
  looks: looksLikeShellInjection,
});
