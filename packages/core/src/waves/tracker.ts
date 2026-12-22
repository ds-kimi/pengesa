import { shortKey } from '../ratelimit/key.ts';
import { touch } from '../ratelimit/lru.ts';

/** Distinct probe paths from one address that make a wave. */
export const WAVE_PATHS = 15;
/** The window those paths must fall in. */
export const WAVE_WINDOW_MS = 60_000;
/** Addresses kept; the least recently seen go first. */
export const WAVE_MAX_ADDRESSES = 10_000;

interface Track {
  start: number;
  paths: Set<string>;
  rules: Set<string>;
  reported: boolean;
  blockedUntil: number;
}

/** A wave just completed: what to tell the sinks once. */
export interface Wave {
  paths: readonly string[];
  rules: readonly string[];
}

/**
 * Per-instance memory of probe findings by address. Memory only and
 * bounded: a wave is a local summary, never shared across instances.
 */
export class WaveTracker {
  readonly #entries = new Map<string, Track>();
  readonly #maxKeys: number;

  constructor(maxKeys: number = WAVE_MAX_ADDRESSES) {
    this.#maxKeys = maxKeys;
  }

  /** True while `ip` is refused for an earlier wave. */
  blocked(ip: string, now: number): boolean {
    const track = this.#entries.get(ip);
    return track !== undefined && track.blockedUntil > now;
  }

  /**
   * Notes a probe on `path` by `ip`; returns the wave the first time the
   * address reaches the threshold in its window, so a scan of hundreds of
   * paths yields one wave per window.
   */
  record(
    ip: string,
    path: string,
    rules: readonly string[],
    now: number,
    blockMs: number,
  ): Wave | undefined {
    let track = this.#entries.get(ip);
    if (!track || now - track.start > WAVE_WINDOW_MS) {
      const blockedUntil = track?.blockedUntil ?? 0;
      track = { start: now, paths: new Set(), rules: new Set(), reported: false, blockedUntil };
    }
    touch(this.#entries, ip, track, this.#maxKeys);
    if (track.reported) return undefined;
    track.paths.add(shortKey(path));
    for (const rule of rules) track.rules.add(rule);
    if (track.paths.size < WAVE_PATHS) return undefined;
    track.reported = true;
    if (blockMs > 0) track.blockedUntil = now + blockMs;
    const wave: Wave = { paths: [...track.paths], rules: [...track.rules] };
    track.paths.clear();
    return wave;
  }

  get size(): number {
    return this.#entries.size;
  }
}
