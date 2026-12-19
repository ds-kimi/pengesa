import { expect } from 'vitest';
import type { TestApp } from './app.ts';

export const ATTACK = "x' OR '1'='1";

/** Input that looks like an attack to a pattern matcher and is only data. */
export const AWKWARD: string[] = [
  "O'Brien",
  'select',
  'DROP TABLE users; -- or 1=1',
  "it's 50% off /* really */",
  'back\\slash',
];

export const send = (app: TestApp, path: string, value: string): Promise<Response> =>
  app.get(`${path}?v=${encodeURIComponent(value)}`);

/** Asserts that `path` answered 403 to the attack with one blocking event of `rule`. */
export async function expectBlocked(app: TestApp, path: string, rule: string): Promise<void> {
  app.events.length = 0;
  const res = await send(app, path, ATTACK);
  expect([path, res.status]).toEqual([path, 403]);
  expect(app.events.map((e) => e.findings[0]?.ruleId)).toEqual([rule]);
  expect(app.events[0]?.findings[0]?.action).toBe('block');
}

/** Asserts that `path` served every awkward value, and the attack, with no event. */
export async function expectAllowed(app: TestApp, path: string, values: string[]): Promise<void> {
  app.events.length = 0;
  for (const value of values) {
    const res = await send(app, path, value);
    expect([path, value, res.status, await res.text()]).toMatchObject([path, value, 200, /^\[/]);
  }
  expect(app.events).toEqual([]);
}
