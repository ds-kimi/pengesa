import type { SqlDialect } from '../../detect/sql/index.ts';
import type { QueryValues } from '../../detect/tenant/index.ts';
import type { Detector, DetectorKind, FileCall } from '../types.ts';

/** A request as a client sends it. */
export interface CaseRequest {
  /** `GET` when left out. */
  method?: string;
  /** Path and query as sent: `/api/invoices/2?full=1`. */
  url: string;
  headers?: Readonly<Record<string, string>>;
  /** A text as it is; anything else is sent as JSON. */
  body?: unknown;
  /** The address of the client; one and the same when left out. */
  ip?: string;
}

/** The dangerous call the application makes, for each kind of detector. */
export interface CaseCalls {
  request: undefined;
  /** `text` is the query as the driver gets it; `postgres` when no dialect is given. */
  sql: { text: string; values?: QueryValues; dialect?: SqlDialect };
  mongo: { collection: string; method: string; filter?: unknown; update?: unknown };
  /** A line for a shell, or a program with its `args`. */
  shell: { command: string; args?: readonly string[] };
  /** The path as the code builds it, `..` included. `read` when `op` is left out. */
  file: { path: string; op?: FileCall['op'] };
  outbound: { host: string; port?: number };
}

/** One request or job, with the call it leads to. */
export type CaseStep<K extends DetectorKind = DetectorKind> = {
  /** The id given to `setUser`. */
  user?: string;
  /** The id given to `setTenant`. */
  tenant?: string;
  /** Milliseconds since the step before. */
  after?: number;
} & ({ request: CaseRequest; job?: undefined } | { job: string; request?: undefined }) &
  (K extends 'request' ? { call?: undefined } : { call: CaseCalls[K] });

/** A case with one step, or with several made in order by the same application. */
export type DetectorCase<K extends DetectorKind = DetectorKind> = {
  /** What happens, in plain words. */
  name: string;
} & (CaseStep<K> | { steps: ReadonlyArray<CaseStep<K>> });

export interface CaseLists<K extends DetectorKind = DetectorKind> {
  /** What the detector must find; at least 2. */
  attacks: ReadonlyArray<DetectorCase<K>>;
  /** What real users do and the detector must let pass; at least 5. */
  normal: ReadonlyArray<DetectorCase<K>>;
}

/** The cases that prove one detector. Build it with `defineCases`. */
export interface DetectorCases<K extends DetectorKind = DetectorKind> extends CaseLists<K> {
  detector: Detector<K>;
}
