import type { StatusSnapshot } from '@pengesa/node/internal';
import type { Line } from '../../../output.ts';

/** Drivers in use whose queries `tenant.setting` does not reach, by the name of their hook. */
const NO_SETTING: readonly (readonly [RegExp, string])[] = [
  [/mongodb$/, 'tenant.setting is for Postgres: no MongoDB call is checked for its tenant.'],
  [
    /^(guard:)?postgres$/,
    'tenant.setting is not checked for postgres.js, which does not say on which connection a query runs: no query of it is checked for its tenant. With pg it is.',
  ],
  [
    /neon/,
    'tenant.setting is checked for Pool and Client of @neondatabase/serverless, and not for what goes over HTTP: neon(), and poolQueryViaFetch.',
  ],
];

/** What `tenant.setting` leaves unchecked with the drivers of the app. */
export function driverLines(hooks: StatusSnapshot['hooks']): Line[] {
  const used = hooks.filter(({ calls }) => calls);
  return NO_SETTING.filter(([hook]) => used.some(({ name }) => hook.test(name))).map(
    ([, text]) => ({ level: 'note', text }),
  );
}
