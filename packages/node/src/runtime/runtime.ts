import { AsyncLocalStorage } from 'node:async_hooks';
import {
  type BlockResponder,
  type Detectors,
  type Engine,
  type EventSink,
  type NormalizedRequest,
  type ResolvedConfig,
  type SharedState,
  type Skips,
  sharedState,
  VERSION,
} from '@pengesa/core';
import type { RequestContext } from '../context/context.ts';

/** Everything `install()` set up, shared by every copy of pengesa in the process. */
export interface Runtime {
  readonly engine: Engine;
  readonly config: ResolvedConfig;
  readonly sinks: readonly EventSink[];
  /** True when the start-up line or an event goes to stdout. */
  readonly writesStdout: boolean;
  /** The application's own checks; undefined when it has none. */
  readonly detectors: Detectors | undefined;
  /** How many request rules run; none after `install()` alone, without an adapter. */
  readonly requestRules: number;
  /** True when the request layer has something to decide at dispatch. */
  readonly inspectsRequests: boolean;
  /** True when a `count: 'failures'` limit needs finished responses counted. */
  readonly countsFailures: boolean;
  allow(request: NormalizedRequest, ip: string | undefined): Skips;
  /** Chooses the answer to a blocked request; the default is used without it. */
  readonly blockResponse: BlockResponder | undefined;
  onError(error: unknown): void;
}

const RUNTIME = 'node.runtime';
const CONTEXT = 'node.context';

export function state(): SharedState {
  return sharedState(VERSION);
}

/** The installed runtime, or undefined before `install()`. */
export function getRuntime(): Runtime | undefined {
  return state().slots.get(RUNTIME) as Runtime | undefined;
}

export function setRuntime(runtime: Runtime): void {
  state().slots.set(RUNTIME, runtime);
}

/** The one request-context store of the process, created on first use. */
export function contextStore(): AsyncLocalStorage<RequestContext> {
  const slots = state().slots;
  let store = slots.get(CONTEXT) as AsyncLocalStorage<RequestContext> | undefined;
  if (!store) {
    store = new AsyncLocalStorage<RequestContext>();
    slots.set(CONTEXT, store);
  }
  return store;
}
