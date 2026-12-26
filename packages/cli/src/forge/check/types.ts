/** `redundant`: right, but the app is as safe without it. */
export type Verdict = 'proved' | 'redundant' | 'rejected';

/** A recorded request that a proved detector would report. */
export interface TrafficHit {
  /** The id of the recorded case. */
  request: string;
  /** What the recording says it is, when it says. */
  label?: string;
  reason: string;
}

/** What `forge check` found out about one detector. */
export interface Result {
  /** Its id, or its file when it does not load. */
  id: string;
  file: string;
  wired: boolean;
  verdict: Verdict;
  /** Why it is not proved; empty when it is. */
  reasons: string[];
  attacks: number;
  /** Attacks it only reports, also in block mode: every match it gives says `unsure`. */
  unsure: number;
  /** Attacks nothing else in the app refuses. */
  onlyHere: number;
  /** Normal cases that reached its check. */
  normal: number;
  traffic: TrafficHit[];
  /** The first error of its check on a recorded request: in the app, that call goes through. */
  trafficError?: string;
}
