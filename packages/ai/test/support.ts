import { EVENT_SCHEMA, type SecurityEvent } from '@pengesa/core';

export function sample(overrides: Partial<SecurityEvent> = {}): SecurityEvent {
  return {
    schema: EVENT_SCHEMA,
    engine: '0.0.0',
    time: '2026-12-19T10:00:00.000Z',
    type: 'flag',
    mode: 'monitor',
    request: { method: 'GET', path: '/search?q=x', ip: '203.0.113.7', userAgent: 'curl/8' },
    findings: [
      {
        ruleId: 'sqli.sink',
        level: 'stable',
        action: 'flag',
        wouldBlock: true,
        reason: 'query structure changed (pg)',
        source: 'query',
        key: 'q',
        value: "' OR 1=1--",
      },
    ],
    ...overrides,
  };
}
