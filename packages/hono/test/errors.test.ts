import { expect, it } from 'vitest';
import { type HonoContext, pengesaErrors } from '../src/index.ts';

it('names the rule of a block that a failed fetch wraps', async () => {
  const seen: unknown[] = [];
  const answer = pengesaErrors(undefined, {
    blockResponse: ({ ruleId }) => {
      seen.push(ruleId);
      return { status: 403, body: 'no', contentType: 'text/plain' };
    },
  });
  const cause = Object.assign(new Error('blocked'), {
    code: 'PENGESA_BLOCKED',
    ruleId: 'ssrf.sink',
  });
  const c: HonoContext = { req: { raw: new Request('https://app.example/x') } };
  const response = await answer(new TypeError('fetch failed', { cause }), c);
  expect(response.status).toBe(403);
  expect(seen).toEqual(['ssrf.sink']);
});
