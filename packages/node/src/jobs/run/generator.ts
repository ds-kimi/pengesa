import { currentContext, runWithContext } from '../../context/context.ts';

type Step = IteratorResult<unknown>;
type Steps = Record<'next' | 'return' | 'throw', (value: unknown) => Step | Promise<Step>>;

const GENERATORS: ReadonlySet<string> = new Set(['[object AsyncGenerator]', '[object Generator]']);

/** True for what a `function*` or an `async function*` returns, and nothing built on one. */
export function isGenerator(value: unknown): value is Steps {
  return GENERATORS.has(Object.prototype.toString.call(value)) && Object.isExtensible(value);
}

/** Takes one step, and calls `end` when it was the last. */
function take(step: () => Step | Promise<Step>, end: () => void): Step | Promise<Step> {
  const over = (result: Step) => {
    if (result.done) end();
    return result;
  };
  let result: Step | Promise<Step>;
  try {
    result = step();
  } catch (error) {
    end();
    throw error;
  }
  if (!(result instanceof Promise)) return over(result);
  return result.then(over, (error) => {
    end();
    throw error;
  });
}

/**
 * Keeps a handler that answers in parts in its context, as the AI SDK allows a
 * tool to. Its code runs when the caller asks for the next part, by then outside
 * the job, where nothing would be checked. Only the context of pengesa is kept:
 * those of the application stay the ones of the caller, as without a guard.
 */
export function keepContext(steps: Steps, end: () => void): void {
  const context = currentContext();
  if (!context) return;
  for (const name of ['next', 'return', 'throw'] as const) {
    const original = steps[name];
    const value = (sent: unknown) =>
      runWithContext(context, () => take(() => original.call(steps, sent), end));
    Object.defineProperty(steps, name, { value, configurable: true, writable: true });
  }
}
