import { beforeAll, describe, expect, it } from 'vitest';
import { buildSuite, runInEdgeVm, runInWorkerd } from './edge/harness.ts';

// The whole core suite again, inside Edge runtimes: no Node globals, no
// Node builtins. A failure here means core used something Edge lacks.
describe('core on Edge runtimes', () => {
  let code = '';
  beforeAll(async () => {
    code = await buildSuite();
  }, 60_000);

  it('passes inside the Edge runtime VM', async () => {
    const result = await runInEdgeVm(code);
    expect(result.failed).toEqual([]);
    expect(result.passed).toBeGreaterThan(50);
  }, 60_000);

  it('passes inside workerd', async () => {
    const result = await runInWorkerd(code);
    expect(result.failed).toEqual([]);
    expect(result.passed).toBeGreaterThan(50);
  }, 60_000);
});
