import type { PrismaWhere } from '../detect/nosql/prisma/operators.ts';
import type { SqlDialect } from '../detect/sql/inject.ts';
import type { OutboundTarget } from '../detect/ssrf/detect.ts';
import type { RequestLike } from '../request/types.ts';

/**
 * A dangerous call the application would make while serving the request,
 * with the argument it would pass. `argument` is written out in full, the
 * way the application built it, escaping included.
 */
export type SinkCall =
  | { kind: 'sql'; argument: string; dialect?: SqlDialect; backslashEscapes?: boolean }
  /** A command line, a file path, an HTML response, a template source, a log line, JavaScript source. */
  | { kind: 'shell' | 'path' | 'html' | 'template' | 'log' | 'code'; argument: string }
  /** A MongoDB filter, pipeline or update. */
  | { kind: 'nosql'; argument: unknown }
  /** The `where` of a Prisma call, with the types of the fields of its models. */
  | { kind: 'prisma'; argument: PrismaWhere }
  | { kind: 'outbound'; argument: OutboundTarget }
  /** The argument list of a program started without a shell. */
  | { kind: 'argv'; argument: readonly string[] }
  /** The key path of a deep set or merge. */
  | { kind: 'assign'; argument: readonly string[] }
  /** A query made for `tenant`, whose rows are told apart by `column`. */
  | {
      kind: 'tenant';
      argument: string;
      tenant: string;
      column: string;
      dialect?: SqlDialect;
      values?: readonly unknown[];
    };

export type RequestOutcome = 'flag' | 'allow';
export type SinkOutcome = 'block' | 'allow';

/** One recorded request, what it is, and what pengesa is expected to do with it. */
export interface CorpusCase {
  id: string;
  /** The detector the case belongs to: `sqli`, `shell`, `path`... */
  detector: string;
  /** The truth about the request, whatever pengesa makes of it. */
  label: 'attack' | 'benign';
  /** Where the case comes from: `own`, a project and its licence, an advisory. */
  source: string;
  note?: string;
  request: RequestLike;
  sink?: SinkCall;
  /**
   * What pengesa does today. `request` is the request layer, which only
   * flags. `sink` says whether the sink check reports the call, which is a
   * block once its rule blocks. An attack expected to be allowed is a known
   * miss, kept so that it shows in the numbers.
   */
  expect: { request: RequestOutcome; sink?: SinkOutcome };
}

export interface CaseResult {
  case: CorpusCase;
  request: RequestOutcome;
  /** Ids of the request-layer rules that matched. */
  rules: string[];
  sink?: SinkOutcome;
  sinkReason?: string;
  /** True when both layers did what the case expects. */
  asExpected: boolean;
}
