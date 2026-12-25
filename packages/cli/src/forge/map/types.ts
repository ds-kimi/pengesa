import type { Dangerous } from './calls/dangerous.ts';

/** A dangerous call a way in may reach, and the functions on the way to it. */
export type MapCall = Dangerous & { via: string[] };

/** One way into the app, with what the code behind it may do. */
export interface MapWay {
  /** `GET /api/invoices/:id`, `action createInvoice`, `job schedule mail`, `tool get_diff`. */
  id: string;
  kind: 'route' | 'action' | 'page' | 'job' | 'tool';
  method?: string;
  path: string;
  /** What `routes` of a detector takes for it. Routes and pages only, when it can be said. */
  pattern?: string;
  file: string;
  line: number;
  /**
   * Of a job or a tool: the names `guardJob` and `guardTool` run it under, which
   * is what `JOB /name` of a detector takes. Absent when neither holds it.
   */
  runsAs?: string[];
  calls: MapCall[];
  /** Calls on the way whose name speaks of who the caller is, a guess, or that the app named as checks. */
  checks: string[];
  /** Files of the app its code goes through, its own first. */
  files: string[];
  /** The package that answers, when no code of the app does. */
  answeredBy?: string;
}

/** A piece of work of a size an agent can read in one go. */
export interface WorkUnit {
  id: string;
  /** Ids of the ways in it covers. */
  ways: string[];
  files: string[];
  lines: number;
  /** Four characters a token, the usual rough count. */
  tokens: number;
}

/** What `pengesa forge map` writes. The same code always gives the same map. */
export interface ForgeMap {
  schema: 1;
  app: { name: string; frameworks: string[] };
  read: { files: number; lines: number; tooLarge: string[]; stopped: boolean };
  ways: MapWay[];
  /** Next.js middleware: runs before the routes its matcher names. */
  proxies: Array<{ file: string; matcher: string[]; checks: string[] }>;
  /**
   * The checks named in `pengesa/forge.json`, with how many ways in go through
   * each. Absent when the app names none.
   */
  named?: Array<{ name: string; ways: number; proxy?: true }>;
  /** Files read by so many ways in that every agent should know them. */
  shared: string[];
  units: WorkUnit[];
  /** What the map knows it does not see. */
  blind: string[];
}
