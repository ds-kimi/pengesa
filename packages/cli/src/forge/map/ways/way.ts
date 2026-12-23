import type { Module } from '../modules/load.ts';
import type { Node } from '../reach/signature.ts';
import type { Span } from '../read/expression.ts';

/** One way into the app: something a client, a visitor, a timer or a model can start. */
export interface Way {
  kind: 'route' | 'action' | 'page' | 'job' | 'tool';
  /** `GET`, `ANY`; absent for a job, a tool and an action. */
  method?: string;
  /** The path with `:name` and `*`, or the name of the action, job or tool. */
  path: string;
  file: string;
  line: number;
  /** The code that runs. */
  starts: Node[];
  /** Checks of the caller made before it, by middleware of its router. */
  before: string[];
  /** The name pengesa itself runs it under: this way in is a `guardTool()` or a `guardJob()`. */
  guard?: string;
  /** The package that gives the handler, when the app does not write it. */
  answeredBy?: string;
}

/** The piece of `module` at `span`, as a place to start from. */
export function nodeAt(module: Module, name: string, span: Span): Node {
  return { module, name, from: span.from, to: span.to };
}

export function lineAt({ source }: Module, i: number): number {
  return source.toks[i]?.line ?? 1;
}

/** One path out of its parts, with single slashes and none at the end. */
export function joinPath(...parts: string[]): string {
  const path = `/${parts.join('/')}`.replace(/\/{2,}/g, '/');
  return path.length > 1 ? path.replace(/\/$/, '') : path;
}
