import type { ResolvedConfig } from '../../config/types.ts';
import { PengesaError } from '../../errors.ts';
import { createMemory } from '../memory/memory.ts';
import type { Detector, DetectorKind } from '../types.ts';
import { checkDetectors } from '../validate.ts';
import { createFaults, type Faults } from './faults.ts';
import { compileRoutes, type RouteMatch } from './routes.ts';

/** A detector ready to run. */
export interface Compiled {
  readonly detector: Detector;
  readonly matches: RouteMatch;
  readonly faults: Faults;
  readonly memory: ReturnType<typeof createMemory>;
}

/** The detectors of an application, by what they look at. */
export type Detectors = ReadonlyMap<DetectorKind, readonly Compiled[]>;

export interface CompileOptions {
  config: Pick<ResolvedConfig, 'rules'>;
  now: () => number;
  onError: (error: unknown) => void;
}

/**
 * Checks and prepares the detectors passed at startup. Undefined when there
 * is none, so that an application without any pays one comparison. Throws
 * `PENGESA_CONFIG` with every problem. One set to `off` is left out.
 */
export function compileDetectors(
  list: readonly Detector[] | undefined,
  { config, now, onError }: CompileOptions,
): Detectors | undefined {
  if (list === undefined) return undefined;
  const problems = checkDetectors(list, config.rules);
  if (problems.length)
    throw new PengesaError('PENGESA_CONFIG', `Invalid detectors:\n  - ${problems.join('\n  - ')}`);
  const byKind = new Map<DetectorKind, Compiled[]>();
  for (const detector of list) {
    if (config.rules[detector.id] === 'off') continue;
    const compiled = {
      detector,
      matches: compileRoutes(detector),
      faults: createFaults(detector.id, now, onError),
      memory: createMemory(now),
    };
    byKind.set(detector.on, [...(byKind.get(detector.on) ?? []), compiled]);
  }
  return byKind.size ? byKind : undefined;
}

/** One detector as `pengesa doctor` shows it. */
export interface DetectorState {
  id: string;
  on: DetectorKind;
  /** Where it runs; absent when it runs on every route. */
  routes?: readonly string[] | undefined;
  /** True while it is switched off: it failed every time so far. */
  off: boolean;
}

export function detectorStates(detectors: Detectors | undefined): DetectorState[] {
  return [...(detectors?.values() ?? [])].flatMap((list) =>
    list.map(({ detector: { id, on, routes }, faults }) => ({ id, on, routes, off: faults.off })),
  );
}
