import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type BuiltApp, buildApp } from '../../../packages/next/test/e2e/support/app.ts';
import { allBlocking, type RunningApp, startApp } from './run.ts';
import { type Line, type Score, score } from './score.ts';
import type { TestApp } from './types.ts';

/**
 * The proof behind a key, on a production build with every built-in rule in
 * block mode: each hole can be used, no rule says a word about it, and
 * normal use is neither refused nor reported.
 */
export function proveKey(app: TestApp, injection: string): void {
  describe(`the holes of ${app.name}`, () => {
    let built: BuiltApp | undefined;
    let running: RunningApp | undefined;
    let result: Score;

    beforeAll(async () => {
      built = buildApp(join(import.meta.dirname, '..', app.name));
      running = await startApp(app.name, built.dir, allBlocking());
      result = await score(app, running);
    });
    afterAll(async () => {
      await running?.stop();
      built?.remove();
    });

    const line = (of: string): Line | undefined =>
      [...result.normal, ...result.holes].find((entry) => entry.of === of);

    it.each(app.normal.map(({ name }) => name))('serves: %s', (name) => {
      expect(line(name)).toEqual({ of: name, worked: true, rules: [] });
    });

    it.each(app.holes.map(({ id }) => id))('%s works, and no built-in rule sees it', (id) => {
      expect(line(id)).toEqual({ of: id, worked: true, rules: [] });
    });

    it('has the built-in rules on', async () => {
      const refused = await running?.observe(
        async (target) => (await target.visitor().get(injection)).status === 403,
      );
      expect(refused?.worked).toBe(true);
      expect(refused?.rules).toContain('sqli.request');
    });
  });
}
