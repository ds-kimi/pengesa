// Run in a child process that never calls install(), as a cron script
// started without `--import` would: the job helpers have nothing to check
// with and must say so once on stderr.
import Database from 'better-sqlite3';
import { guardJob, untrusted } from '../../src/index.ts';

const db = new Database(':memory:');
db.exec("CREATE TABLE events (actor TEXT); INSERT INTO events VALUES ('ann'), ('bob')");
const digest = guardJob('weekly-digest', (name: string) =>
  db.prepare(`SELECT * FROM events WHERE actor = '${untrusted(name)}'`).all(),
);
const rows = [digest("x' OR '1'='1"), digest('ann'), untrusted(['more'])];
process.stdout.write(JSON.stringify(rows.map((r) => r.length)));
