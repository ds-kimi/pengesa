import { afterEach, expect, it, vi } from 'vitest';
import { pengesa } from '../src/index.ts';

const error = vi.spyOn(console, 'error').mockImplementation(() => {});
afterEach(() => error.mockClear());

it('is quiet in monitor, and in block once a rule is named', () => {
  pengesa({ mode: 'monitor' });
  pengesa({ mode: 'block', rules: { 'probe.dotenv': 'block' } });
  expect(error).not.toHaveBeenCalled();
});

it('says once that mode block alone blocks no request rule', () => {
  pengesa({ mode: 'block' });
  pengesa({ mode: 'block' });
  expect(error.mock.calls.map(([text]) => text)).toEqual([
    expect.stringContaining('[pengesa] mode block, but no request rule blocks'),
  ]);
});
