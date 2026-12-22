/** One request of a visitor, and what the shop answers when nothing refuses it. */
export interface Step {
  /** Seconds since the request before it. */
  after: number;
  method: 'GET' | 'POST';
  url: string;
  body?: Record<string, unknown>;
  status: number;
}

/** A way people behave; `make` writes one visit, different each time. */
export interface Kind {
  id: string;
  /** What this visitor is doing, for the table. */
  what: string;
  make(rng: Rng): Step[];
}

/** Random choices from a seed, so that a session is the same on every run. */
export class Rng {
  #state: number;

  constructor(seed: string) {
    this.#state = [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
  }

  /** A whole number from `min` to `max`, both included. */
  int(min: number, max: number): number {
    this.#state = (this.#state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.#state ^ (this.#state >>> 15), 1 | this.#state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return min + (((t ^ (t >>> 14)) >>> 0) % (max - min + 1));
  }

  /** `count` different members of `list`, in a random order. */
  some<T>(list: readonly T[], count: number): T[] {
    const left = [...list];
    const taken = Math.min(count, left.length);
    return Array.from(
      { length: taken },
      () => left.splice(this.int(0, left.length - 1), 1)[0] as T,
    );
  }
}

/** A page opened, with its query. */
export function get(path: string, query: Record<string, string> = {}, status = 200): Step {
  const text = new URLSearchParams(query).toString();
  return { after: 0, method: 'GET', url: text ? `${path}?${text}` : path, status };
}

/** A form or an API call sent as JSON. */
export function post(path: string, body: Record<string, unknown>, status = 200): Step {
  return { after: 0, method: 'POST', url: path, body, status };
}

const PAGES = [
  '/',
  '/search?q=lamp',
  '/products/12',
  '/products/48',
  '/products/7',
  '/cart',
  '/help',
];

/**
 * The steps at the pace of a person, 4 to 40 seconds apart, with ordinary
 * pages in between. Attackers get the same pace and the same pages: speed
 * and a lack of page views would give them away for reasons the rules
 * already cover.
 */
export function visit(rng: Rng, steps: readonly Step[]): Step[] {
  const all = steps.flatMap((step) =>
    rng.int(0, 2) === 0 ? [get(rng.some(PAGES, 1)[0] as string), step] : [step],
  );
  return [get('/'), ...all, get(rng.some(PAGES, 1)[0] as string)].map((step) => ({
    ...step,
    after: rng.int(4, 40),
  }));
}
