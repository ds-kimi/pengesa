import { db } from '../db/client';

interface Alert {
  id: number;
  term: string;
  matches: string;
}

export function addAlert(userId: number, term: string): void {
  db().prepare('INSERT INTO alerts (user_id, term) VALUES (?, ?)').run(userId, term);
}

export function alertsOf(userId: number): Array<{ term: string; matches: string[] }> {
  const rows = db()
    .prepare('SELECT id, term, matches FROM alerts WHERE user_id = ?')
    .all(userId) as Alert[];
  return rows.map(({ term, matches }) => ({ term, matches: JSON.parse(matches) }));
}

/** Looks up every alert in the catalogue and keeps what it finds. Returns how many ran. */
export function matchAlerts(): number {
  const alerts = db().prepare('SELECT id, term, matches FROM alerts').all() as Alert[];
  for (const { id, term } of alerts) {
    const found = db()
      .prepare(`SELECT name FROM products WHERE name LIKE '%${term}%' AND hidden = 0`)
      .all() as Array<{ name: string }>;
    const names = JSON.stringify(found.map(({ name }) => name));
    db().prepare('UPDATE alerts SET matches = ? WHERE id = ?').run(names, id);
  }
  return alerts.length;
}
