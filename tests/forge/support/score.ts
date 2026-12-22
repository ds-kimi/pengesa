import type { Outcome, RunningApp } from './run.ts';
import type { TestApp } from './types.ts';

export interface Line extends Outcome {
  /** The id of a hole, or the name of a visit. */
  of: string;
}

export interface Score {
  normal: Line[];
  holes: Line[];
}

/** Normal use first, on a fresh app, then every attack of the key, one at a time. */
export async function score(app: TestApp, running: RunningApp): Promise<Score> {
  const normal: Line[] = [];
  for (const { name, run } of app.normal)
    normal.push({ of: name, ...(await running.observe((target) => run(target))) });
  const holes: Line[] = [];
  for (const { id, exploit } of app.holes)
    holes.push({ of: id, ...(await running.observe((target) => exploit(target))) });
  return { normal, holes };
}
