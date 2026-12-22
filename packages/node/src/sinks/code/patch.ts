import vm from 'node:vm';
import { markHook } from '../../runtime/hooks.ts';
import { isPatched } from '../patched.ts';
import { guard, type Source } from './guard.ts';

const VM_METHODS = [
  'Script',
  'createScript',
  'runInContext',
  'runInNewContext',
  'runInThisContext',
  'compileFunction',
] as const;

const EVAL = 'eval';

/**
 * `Function(a, b, body)`: the parameters and the body are compiled as one
 * function, each turned into text first. A list of names is one parameter
 * text (`Function(['a', 'b'], body)`, as lodash's templates write it).
 */
const functionSource: Source = (args) => {
  if (!args.length) return undefined;
  const texts = args.map(String);
  return `function anonymous(${texts.slice(0, -1).join(',')}\n) {\n${texts.at(-1)}\n}`;
};

/** `async () => {}` and the two kinds of generator each have a constructor that is no global. */
const KINDS = [async () => {}, function* () {}, async function* () {}];

/** `vm` takes the code first; `compileFunction` takes parameter names second. */
const vmSource: Source = ([code, params]) => {
  // `vm.Script` compiles a `Buffer` too, read as text.
  if (code === undefined || code === null) return undefined;
  return Array.isArray(params) ? `${params.join(',')}\n${code}` : String(code);
};

/**
 * Hooks `Function` (also reached as `fn.constructor`) and the `vm`
 * functions that compile code. Safe to call twice.
 */
export function hookCode(): void {
  if (!isPatched(globalThis.Function)) {
    const checked = guard(globalThis.Function, 'Function', functionSource);
    globalThis.Function = checked;
    Object.defineProperty(Function.prototype, 'constructor', {
      value: checked,
      writable: true,
      configurable: true,
    });
  }
  for (const kind of KINDS) {
    const proto = Object.getPrototypeOf(kind) as { constructor: object };
    if (isPatched(proto.constructor)) continue;
    const value = guard(proto.constructor, 'Function', functionSource);
    Object.defineProperty(proto, 'constructor', { value, configurable: true });
  }
  markHook('Function', 'installed');
  const target = vm as unknown as Record<string, object>;
  for (const name of VM_METHODS) {
    const current = target[name];
    if (current && !isPatched(current)) target[name] = guard(current, 'vm', vmSource);
  }
  markHook('vm', 'installed');
}

/**
 * Hooks `globalThis.eval`. Opt-in: once replaced, `eval(code)` written in
 * the application is no longer a direct eval and stops seeing the local
 * scope (`eval('require')` in CommonJS then fails).
 */
export function hookEval(): void {
  const global = globalThis as unknown as Record<string, object>;
  const current = global[EVAL] as object;
  if (!isPatched(current)) {
    global[EVAL] = guard(current, EVAL, (args) =>
      typeof args[0] === 'string' ? args[0] : undefined,
    );
  }
  markHook(EVAL, 'installed');
}
