import type { SqlDialect } from '../detect/sql/index.ts';
import type { QueryValues } from '../detect/tenant/index.ts';
import type { DetectorMemory } from './memory/memory.ts';

/** A query about to be sent. */
export interface SqlCall {
  dialect: SqlDialect;
  text: string;
  /** The bound values; undefined when the driver does not pass them along. */
  values: QueryValues;
  /** See `queryShape`; undefined when the query cannot be read. */
  readonly shape: string | undefined;
  /** Lower-case names of the tables it names, at any depth. */
  readonly tables: readonly string[];
}

/** A MongoDB call that takes a filter, a pipeline or an update. */
export interface MongoCall {
  collection: string;
  method: string;
  /** The filter, or the pipeline of `aggregate`. */
  filter: unknown;
  /** The update of `updateOne` and the like, else undefined. */
  update: unknown;
}

/** A program about to be started. */
export interface ShellCall {
  /** The line given to a shell, or the program. */
  command: string;
  /** The arguments of a program started without a shell. */
  args: readonly string[];
  /** True when a shell reads `command`. */
  shell: boolean;
}

/** A path about to be used by `fs`. */
export interface FileCall {
  /** Absolute, with `..` resolved. */
  path: string;
  /** `write` is everything that changes the disk, removal included. */
  op: 'read' | 'write';
}

/** A connection about to be opened, or used again for another request. */
export interface OutboundCall {
  /** As the application asked for it: a name, or an address. Lower case, no dot at the end. */
  host: string;
  port: number | undefined;
}

/** What `call` is for each kind of detector. */
export interface DetectorCalls {
  request: undefined;
  sql: SqlCall;
  mongo: MongoCall;
  shell: ShellCall;
  file: FileCall;
  outbound: OutboundCall;
}

export type DetectorKind = keyof DetectorCalls;

type Many = string | readonly string[];

/** The request being served, read only. Client input: every value may be hostile. */
export interface DetectorRequest {
  readonly method: string;
  /** The decoded path, without the query. */
  readonly path: string;
  /** The `:name` segments of the detector's route, and what the framework gave. */
  readonly params: Readonly<Record<string, string | undefined>>;
  /** A name sent several times holds a list. */
  readonly query: Readonly<Record<string, Many | undefined>>;
  /** Lower-case names. */
  readonly headers: Readonly<Record<string, string | undefined>>;
  readonly cookies: Readonly<Record<string, string | undefined>>;
  /** Parsed JSON, or the fields of a form; undefined for any other body. */
  readonly body: unknown;
  readonly ip: string | undefined;
}

export interface DetectorMatch {
  /** Short, safe to log: no value of the request in it. */
  reason: string;
  /** The offending value; truncated and redacted before it is logged. */
  value?: string | undefined;
  /** True reports the call and never blocks it. */
  unsure?: boolean | undefined;
}

export interface DetectorInput<K extends DetectorKind, J extends boolean = false> {
  call: DetectorCalls[K];
  /** Undefined in a job and at startup, which only `jobs: true` sees. */
  request: J extends true ? DetectorRequest | undefined : DetectorRequest;
  /** The id given to `setUser`, once it was called. */
  user: string | undefined;
  /** The id given to `setTenant`, once it was called. */
  tenant: string | undefined;
  memory: DetectorMemory;
}

/** A check written for one application. Build it with `defineDetector`. */
export interface Detector<K extends DetectorKind = DetectorKind, J extends boolean = boolean> {
  /** Starts with `app.`, which no built-in rule does. */
  readonly id: string;
  readonly on: K;
  /**
   * Where it runs: `'GET /api/invoices/:id'`, or a path alone for every
   * method. Patterns as in the config, and `:name` for a segment that
   * `request.params` holds. Every route when left out. `'JOB /name'` is
   * the job of that name.
   */
  readonly routes?: readonly string[];
  /** What goes wrong without it, for whoever reads the report. */
  readonly why: string;
  /** Also run in jobs and at startup. Not for `on: 'request'`. */
  readonly jobs?: J;
  /** Must be synchronous. Returns what is wrong, or nothing to pass. */
  // biome-ignore lint/suspicious/noConfusingVoidType: a check that finds nothing returns nothing
  check(input: DetectorInput<K, J>): DetectorMatch | null | undefined | void;
}
