import { postgresAvailable, startPostgres } from '../../../../tests/support/postgres.ts';
import { SCHEMA } from './contexts.ts';
import { postgresSubject, SERVER_ARGS } from './oracle.ts';
import { describeDifferential } from './suite.ts';

describeDifferential('postgres', {
  unavailable: postgresAvailable() ? undefined : 'needs Docker or a local Postgres',
  async start() {
    const db = await startPostgres(SCHEMA, SERVER_ARGS);
    return { subject: postgresSubject(db.url), stop: db.stop };
  },
});
