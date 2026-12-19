import type { DatabaseSync, StatementSync } from 'node:sqlite';
import type { Fingerprint, Oracle } from './oracle.ts';
import type { Subject } from './run.ts';
import { SQLITE_CONTEXTS, SQLITE_SCHEMA } from './sqlite-contexts.ts';

// What SQLite itself says about a query, without running it.
//
// EXPLAIN gives the bytecode the statement compiles to. With the operands
// that hold a constant masked, it is the same program for any value that
// stayed one literal. The names of the result columns are added, since an
// alias never reaches the bytecode. `prepare` compiles the first statement
// only; what follows it is compiled in turn, so a second statement shows.
// Unlike the other engines' fingerprints this one is blind to a change that
// compiles to the same program, such as a pair of parentheses.

/** Opcodes that load a constant; their operands are the constant. */
const CONSTANT = new Set(['String8', 'String', 'Integer', 'Int64', 'Real', 'Blob']);
const MAX_STATEMENTS = 16;

interface Op {
  opcode: string;
  p1: number;
  p2: number;
  p3: number;
  p4: string | null;
  p5: number;
}

function program(statement: StatementSync): string {
  return (statement.all() as unknown as Op[])
    .map((op) =>
      CONSTANT.has(op.opcode)
        ? `Const ${op.p2}`
        : `${op.opcode} ${op.p1} ${op.p2} ${op.p3} ${op.p4}`,
    )
    .join(';');
}

/** Names as they would be written between double quotes. */
function columns(db: DatabaseSync, sql: string): string {
  const names = db
    .prepare(sql)
    .columns()
    .map((column) => String(column.name));
  return names.map((name) => name.replaceAll('"', '""')).join(',');
}

function fingerprint(db: DatabaseSync, sql: string): Fingerprint {
  const prints: string[] = [];
  let rest = sql;
  try {
    for (let n = 0; n < MAX_STATEMENTS && rest.trim(); n++) {
      const one = db.prepare(rest).sourceSQL;
      // Whitespace and comments compile to nothing.
      if (!one) break;
      prints.push(`${program(db.prepare(`EXPLAIN ${one}`))} [${columns(db, one)}]`);
      rest = rest.slice(rest.indexOf(one) + one.length);
    }
  } catch (error) {
    return `error:${(error as Error).message.split(':')[0]}`;
  }
  return prints.join(' | ');
}

/** SQLite as a subject of the differential run; `sqlite` is `node:sqlite`. */
export function sqliteSubject(sqlite: typeof import('node:sqlite')): Subject {
  const open = async (): Promise<Oracle> => {
    const db = new sqlite.DatabaseSync(':memory:');
    db.exec(SQLITE_SCHEMA);
    return { fingerprint: async (sql) => fingerprint(db, sql), close: async () => db.close() };
  };
  return { dialect: 'sqlite', contexts: SQLITE_CONTEXTS, backslashDefault: false, open };
}
