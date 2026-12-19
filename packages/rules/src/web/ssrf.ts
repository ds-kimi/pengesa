import { looksLikeSsrf, type Rule } from '@pengesa/core';
import { valueRule } from '../value-rule.ts';

export const ssrfRequest: Rule[] = valueRule({
  id: 'ssrf.request',
  description: 'A request value that is a URL to a host inside the network.',
  looks: looksLikeSsrf,
  // Headers are left out: `Referer`, `Origin` and `Host` hold the address
  // of the application itself, which is a private one behind any proxy.
  sources: ['query', 'body', 'param', 'cookie'],
});
