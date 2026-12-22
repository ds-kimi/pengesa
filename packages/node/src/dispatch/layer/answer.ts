import type { ServerResponse } from 'node:http';
import type { ServerHttp2Stream } from 'node:http2';

/** The calls that begin an answer: any of them sends the headers. */
const RESPONSE = ['writeHead', 'flushHeaders', 'write', 'end'];
const STREAM = ['respond', 'respondWithFile', 'respondWithFD', 'write', 'end'];

type Method = (this: unknown, ...args: unknown[]) => unknown;

/**
 * Calls `decide` once, when the handler begins to answer and nothing is
 * sent yet. It says whether it answered in the handler's place; what the
 * handler sends is then dropped. Middleware such as `compression` keeps the
 * methods of now and puts its own on top: a refusal is written with the
 * ones below, since the middleware is in the middle of the first answer.
 */
export function beforeAnswer(
  answer: ServerResponse | ServerHttp2Stream,
  decide: () => boolean,
): void {
  const target = answer as unknown as Record<string, Method>;
  const names = 'respond' in answer ? STREAM : RESPONSE;
  const below = Object.fromEntries(names.map((name) => [name, target[name] as Method]));
  let decided = false;
  let refused = false;
  const decideOnce = () => {
    if (decided) return;
    decided = true;
    const above = Object.fromEntries(names.map((name) => [name, target[name] as Method]));
    Object.assign(target, below);
    refused = decide();
    if (!refused) Object.assign(target, above);
  };
  for (const name of names) {
    target[name] = function begun(...args) {
      decideOnce();
      // A refusal left methods on `answer` that do nothing.
      return (refused ? target[name] : below[name])?.apply(this, args);
    };
  }
}
