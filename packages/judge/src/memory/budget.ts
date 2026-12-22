const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

interface Period {
  name: string;
  ms: number;
  max: number;
  start: number;
  used: number;
  told: boolean;
}

/**
 * Counts the calls to the model per minute and per day. `take` is false
 * when one of them is used up, and says so once per period through `tell`.
 */
export function createBudget(
  perMinute: number,
  perDay: number,
): (now: number, tell: (error: Error) => void) => boolean {
  const period = (name: string, ms: number, max: number): Period => {
    return { name, ms, max, start: Number.NEGATIVE_INFINITY, used: 0, told: false };
  };
  const periods = [period('minute', MINUTE_MS, perMinute), period('day', DAY_MS, perDay)];
  return (now, tell) => {
    for (const p of periods)
      if (now - p.start >= p.ms) Object.assign(p, { start: now, used: 0, told: false });
    const spent = periods.find((p) => p.used >= p.max);
    if (!spent) {
      for (const p of periods) p.used++;
      return true;
    }
    if (!spent.told)
      tell(
        new Error(
          `judge: ${spent.max} calls this ${spent.name} are used up; clients go unreviewed until the next one`,
        ),
      );
    spent.told = true;
    return false;
  };
}
