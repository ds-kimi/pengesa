import { createEngine } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { xdebugProbe } from './rule.ts';

const inspect = (url: string, headers: Record<string, string> = {}) =>
  createEngine({ mode: 'block' }, { rules: [xdebugProbe], sinks: [], env: {} }).inspect({
    method: 'GET',
    url,
    headers,
  });

describe('example.xdebug', () => {
  it('flags a request that starts a session, in any spelling', async () => {
    for (const url of ['/?XDEBUG_SESSION_START=phpstorm', '/index.php?xdebug_session_start=1']) {
      const decision = await inspect(url);
      expect(decision.findings[0]?.ruleId).toBe('example.xdebug');
    }
  });

  it('flags the session cookie', async () => {
    const decision = await inspect('/', { cookie: 'a=1; XDEBUG_SESSION=x' });
    expect(decision.findings[0]?.ruleId).toBe('example.xdebug');
  });

  it('only flags in block mode, because it is a preview', async () => {
    const decision = await inspect('/?XDEBUG_SESSION_START=1');
    expect(decision.action).toBe('flag');
  });

  it('leaves look-alikes alone', async () => {
    for (const url of ['/docs/xdebug-setup', '/?q=XDEBUG_SESSION_START', '/?session=1']) {
      expect((await inspect(url)).findings).toEqual([]);
    }
    expect((await inspect('/', { cookie: 'MY_XDEBUG_SESSION=1' })).findings).toEqual([]);
  });
});
