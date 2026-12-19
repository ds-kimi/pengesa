import { register as pengesa } from 'pengesa/next';
import { fixtureConfig } from './lib/pengesa-config';

// `FIXTURE_FS=off` leaves the `fs` hook out, to measure what it costs.
// `FIXTURE_DISPATCH=off` leaves the HTTP server alone, as on a platform where
// it cannot be hooked: only the guards and the proxy see requests then.
export function register() {
  pengesa(fixtureConfig(), {
    hooks: {
      fs: process.env.FIXTURE_FS !== 'off',
      dispatch: process.env.FIXTURE_DISPATCH !== 'off',
    },
  });
}
