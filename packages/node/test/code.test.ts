import vm, { runInNewContext as importedRun } from 'node:vm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hookReport } from '../src/index.ts';
import { param, startApp, type TestApp } from './support/app.ts';
import type { Handler } from './support/server.ts';

let app: TestApp;

const text =
  (run: (value: string) => unknown): Handler =>
  (req, res) => {
    res.end(String(run(param(req.url, 'v'))));
  };

const routes: Record<string, Handler> = {
  '/function': text((v) => new Function(`return ${v}`)()),
  '/function-string': text((v) => Function(`return "${v}"`)()),
  '/constructor': text((v) => (() => 0).constructor(`return "${v}"`)()),
  '/vm': text((v) => vm.runInNewContext(`x = "${v}"`)),
  '/vm-imported': text((v) => importedRun(`x = '${v}'`)),
  '/script': text((v) => new vm.Script(`"${v}"`).runInNewContext()),
  '/template': text((v) => vm.runInNewContext(`\`hello ${v}\``)),
  '/compile': text((v) => vm.compileFunction(`return "${v}"`)()),
};

beforeAll(async () => {
  app = await startApp({ mode: 'block', rules: { 'code.sink': 'block' } }, routes);
});
afterAll(async () => {
  await app.server.close();
});
beforeEach(() => {
  app.events.length = 0;
});

const get = (route: string, value: string) => app.get(`${route}?v=${encodeURIComponent(value)}`);

describe('code injection', () => {
  it.each([
    ['/function', '1; globalThis.pwned = 1'],
    ['/function-string', '"; globalThis.pwned = 1; "'],
    ['/constructor', '" + (globalThis.pwned = 1) + "'],
    ['/vm', '"; this.pwned = 1; "'],
    ['/vm-imported', "'; this.pwned = 1; '"],
    ['/script', '" + (this.pwned = 1) + "'],
    ['/template', '${this.pwned = 1}'],
    ['/compile', '"; return 1; "'],
  ])('blocks %s before the code is compiled', async (route, value) => {
    const res = await get(route, value);
    expect(res.status).toBe(403);
    expect((globalThis as { pwned?: number }).pwned).toBeUndefined();
    expect(JSON.stringify(app.events[0])).toContain('code.sink');
  });

  it.each([
    ['/function', '42'],
    ['/function', '-2.5'],
    ['/function-string', 'hello world; really'],
    ['/constructor', 'a + b'],
    ['/vm', "it's fine"],
    ['/template', 'dear $user'],
    ['/compile', 'x / y'],
  ])('runs %s for a value that stays data', async (route, value) => {
    const res = await get(route, value);
    expect(res.status).toBe(200);
    expect(app.events).toEqual([]);
  });
});

describe('the hooked Function and vm', () => {
  it('keep their identity for instanceof, prototype and subclasses', () => {
    expect(() => 0).toBeInstanceOf(Function);
    expect((() => 0).constructor).toBe(Function);
    expect(Function.prototype.constructor).toBe(Function);
    expect(new vm.Script('1')).toBeInstanceOf(vm.Script);
    class Sub extends vm.Script {}
    expect(new Sub('1')).toBeInstanceOf(vm.Script);
  });

  it('compile anything outside a request', () => {
    expect(new Function('a', 'b', 'return a + b')(1, 2)).toBe(3);
    expect(vm.runInNewContext('"a;b" + 1')).toBe('a;b1');
    expect(app.events).toEqual([]);
  });

  it('are reported active once called, and eval is left alone', () => {
    const names = hookReport().hooks.map((hook) => `${hook.name}:${hook.status}`);
    expect(names).toContain('Function:active');
    expect(names).toContain('vm:active');
    expect(names.some((name) => name.startsWith('eval:'))).toBe(false);
    expect(app.errors).toEqual([]);
  });
});
