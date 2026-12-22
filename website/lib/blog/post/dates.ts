const DAY = 86_400_000;
const paris = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  hour: 'numeric',
  hourCycle: 'h23',
});

export function isDay(text: string): boolean {
  const at = new Date(`${text}T00:00:00Z`);
  return /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(+at) && dayAfter(text, 0) === text;
}

export function dayAfter(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** 09:00 in Paris on that day: an hour earlier for the rest of the world in summer. */
export function goesLive(day: string): Date {
  const nine = new Date(`${day}T09:00:00Z`);
  const ahead = Number(paris.format(nine)) - 9;
  return new Date(+nine - ahead * 3_600_000);
}

/** The moment of this build. One for all its workers, so that no list names a missing page. */
export function buildTime(): Date {
  const given = process.env.SITE_BUILD_TIME;
  const time = given ? new Date(given) : new Date();
  if (Number.isNaN(+time)) throw new Error(`SITE_BUILD_TIME is not a time: ${given}`);
  return time;
}

export function longDate(day: string): string {
  const format = { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' } as const;
  return new Intl.DateTimeFormat('en-GB', format).format(new Date(`${day}T00:00:00Z`));
}
