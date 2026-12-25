import { resolve } from 'node:path';
import { rulesFor } from '@pengesa/rules';
import { readStatus } from '../../doctor/status.ts';
import { installedVersions } from '../../doctor/versions.ts';
import { loadConfig } from '../../replay/config.ts';
import { changedWays, type Watched } from '../lock/watched.ts';
import { mapApp } from '../map/map.ts';
import { type Loaded, loadDetectors } from './load/load.ts';
import { prove } from './prove.ts';
import { recordedTraffic } from './run/moves/traffic.ts';
import type { Result } from './types.ts';

interface Work {
  loaded: Loaded[];
  isChosen: (one: Loaded) => boolean;
  changes?: Watched[];
  /** With `changes`; see there. */
  unlocked?: string[];
}

/** What to prove: all of it, or what the changes touch. One that does not load may be either. */
async function workOf(root: string, onlyChanged: boolean): Promise<Work> {
  if (!onlyChanged) return { loaded: await loadDetectors(root), isChosen: () => true };
  const { changes, loaded, unlocked } = await changedWays(root, mapApp(root).signed);
  const touched = new Set(changes.flatMap(({ detectors }) => detectors));
  return {
    loaded,
    changes,
    unlocked,
    isChosen: ({ id, detector }) => !detector || touched.has(id),
  };
}

export interface ProofOptions {
  changed?: boolean | undefined;
  traffic?: string | undefined;
  config?: string | undefined;
}

export interface Proof extends Omit<Work, 'isChosen'> {
  results: Result[];
  /** Recorded requests that were replayed. */
  requests: number;
  /** `tenant.setting`, when the app has it: no case can be compared with it. */
  setting: string | undefined;
}

/** Loads the detectors of the app at `root` and proves them. */
export async function proofOf(root: string, options: ProofOptions): Promise<Proof> {
  const { isChosen, ...work } = await workOf(root, options.changed ?? false);
  const file = options.config && resolve(root, options.config);
  const { config } = await loadConfig(file, readStatus(root));
  const traffic = recordedTraffic(root, options.traffic);
  const builtIn = { rules: rulesFor(installedVersions(root)), tenant: config.tenant };
  const results = await prove(work.loaded, isChosen, { builtIn, traffic });
  const setting = config.tenant?.setting;
  return { ...work, results, requests: traffic?.moves.length ?? 0, setting };
}
