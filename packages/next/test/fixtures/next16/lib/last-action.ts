// Where the server action leaves its result for the test to read. It lives
// on `globalThis` because the action and the status route are bundled apart.
const store = globalThis as { fixtureLastAction?: number | null };

export function setLastAction(rows: number): void {
  store.fixtureLastAction = rows;
}

export function lastAction(): number | null {
  return store.fixtureLastAction ?? null;
}
