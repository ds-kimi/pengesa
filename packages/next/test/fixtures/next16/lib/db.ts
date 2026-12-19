import { guard } from 'pengesa/next';
import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;

// One pool relies on the automatic hook, the other is wrapped by hand.
const hooked = new Pool({ connectionString, max: 2 });
const guarded = guard(new Pool({ connectionString, max: 2 }));

export interface User {
  id: number;
  name: string;
}

function pool(via: string | undefined): Pool {
  return via === 'guard' ? guarded : hooked;
}

/** Vulnerable on purpose: the name is pasted into the query. */
export async function usersNamedUnsafe(name: string, via?: string): Promise<User[]> {
  const sql = `SELECT id, name FROM users WHERE name = '${name}' ORDER BY id`;
  return (await pool(via).query<User>(sql)).rows;
}

/** The same query, parameterised. */
export async function usersNamedSafe(name: string, via?: string): Promise<User[]> {
  const sql = 'SELECT id, name FROM users WHERE name = $1 ORDER BY id';
  return (await pool(via).query<User>(sql, [name])).rows;
}
