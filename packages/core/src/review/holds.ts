import { clientKey } from '../ratelimit/key.ts';
import { touch } from '../ratelimit/lru.ts';

/** Clients kept; the oldest hold goes first. */
export const MAX_HOLDS = 10_000;

/** Clients refused for a while, in this instance only. An IPv6 client is its /64. */
export class HoldTracker {
  readonly #until = new Map<string, number>();

  held(ip: string, now: number): boolean {
    if (!this.#until.size) return false;
    const key = clientKey(ip);
    const until = this.#until.get(key);
    if (until === undefined) return false;
    if (until > now) return true;
    this.#until.delete(key);
    return false;
  }

  /** Holds `client`, an address or the key made from one. */
  hold(client: string, until: number): void {
    touch(this.#until, clientKey(client), until, MAX_HOLDS);
  }
}
