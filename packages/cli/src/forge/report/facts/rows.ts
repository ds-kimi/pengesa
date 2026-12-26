import type { Detector } from '@pengesa/core';
import type { Proof } from '../../check/proof.ts';
import type { Verdict } from '../../check/types.ts';
import { plural } from '../../map/output/words.ts';

/** One line of the detectors table. */
export interface Row {
  id: string;
  on: string;
  verdict: Verdict;
  wired: boolean;
  attacks: number;
  /** Attacks it only reports, also in block mode. */
  unsure: number;
  onlyHere: number;
  normal: number;
  /** Recorded requests it would report. */
  traffic: number;
  /** Its check throws on one of them. */
  fails: boolean;
  /** What it watches, in words; with the names of the routes only in detail. */
  where: string;
  why?: string;
}

function whereOf(detector: Detector | undefined, detailed: boolean): string {
  if (!detector) return '';
  const { routes } = detector;
  if (!routes) return 'everywhere';
  return detailed ? routes.join(', ') : plural(routes.length, 'route');
}

/** The detectors as the report shows them. */
export function rows({ loaded, results }: Proof, detailed: boolean): Row[] {
  return results.map(({ file, id, reasons: _, traffic, trafficError, ...result }, i) => {
    const detector = loaded.find((one) => one.file === file)?.detector;
    return {
      ...result,
      id: detector ? id : `file ${i + 1}, which does not load`,
      on: detector?.on ?? '',
      traffic: traffic.length,
      fails: trafficError !== undefined,
      where: whereOf(detector, detailed),
      ...(detailed && detector && { why: detector.why }),
    };
  });
}
