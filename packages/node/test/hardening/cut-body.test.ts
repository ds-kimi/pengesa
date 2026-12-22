import { expect, it } from 'vitest';
import { isIncomplete } from '../../src/context/candidates.ts';
import type { RequestContext } from '../../src/context/context.ts';

it('notices a body that goes on after exactly as many bytes as are kept', () => {
  const body = { chunks: [Buffer.from('{"a":1}')], bytes: 7, truncated: false };
  const head = { method: 'POST', url: '/', headers: { 'content-type': 'application/json' } };
  const context: RequestContext = { head, res: undefined, body };
  // A query made while the body still arrives: the session, for one.
  expect(isIncomplete(context)).toBe(false);
  body.truncated = true;
  expect(isIncomplete(context)).toBe(true);
});
