import {
  type AiFetch,
  type Env,
  type Prompt,
  type Provider,
  resolveProvider,
  send,
} from '@pengesa/ai';
import { PengesaError } from '@pengesa/core';
import type { JudgeOptions } from '../options.ts';

/** Small on purpose: it reads a few events and picks one of three words. */
export const JUDGE_DEFAULT_MODEL = 'claude-haiku-5-5';

function environment(): Env {
  return (globalThis as { process?: { env?: Env } }).process?.env ?? {};
}

function providerFor({ provider, model, baseUrl }: JudgeOptions): Provider {
  try {
    return resolveProvider({ provider, model, baseUrl }, environment(), JUDGE_DEFAULT_MODEL);
  } catch (error) {
    const problem = (error as Error).message.replace('--model', '`model`');
    throw new PengesaError('PENGESA_CONFIG', `Invalid judge options:\n  - ${problem}`);
  }
}

/** Fails after `ms`: the caller's own function may never settle. */
async function atMost<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${ms} ms`)), ms);
    timer.unref?.();
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The function that asks the model. Throws `PENGESA_CONFIG` here, at
 * start-up, when no provider can be made from the options and the
 * environment.
 */
export function connectModel(
  options: JudgeOptions,
  timeoutMs: number,
): (prompt: Prompt) => Promise<string> {
  const { ask } = options;
  if (ask) return (prompt) => atMost(ask(prompt), timeoutMs);
  const provider = providerFor(options);
  const fetch: AiFetch = (url, init) => globalThis.fetch(url, init);
  return (prompt) => send(provider, prompt, fetch, timeoutMs);
}
