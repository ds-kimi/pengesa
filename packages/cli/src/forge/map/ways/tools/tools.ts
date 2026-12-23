import type { App, Module } from '../../modules/load.ts';
import type { Span } from '../../read/expression.ts';
import { lineAt, nodeAt, type Way } from '../way.ts';
import { aiTools } from './ai.ts';
import { mcpTools } from './mcp.ts';
import { wrappedTools } from './wrapped.ts';

/** A tool that a model can call, as it was found in the code. */
export interface Tool {
  /** Absent when it is only known at run time. */
  name?: string;
  /** The first token of the call that makes it. */
  at: number;
  /** Where its code is. */
  work: Span;
  /** Made by `guardTool()` itself. */
  guards?: true;
}

const isIn = ({ from, to }: Span, at: number) => from <= at && at <= to;

/** Every tool of `module`, one inside another counted once: `registerTool('x', guardTool('x', …))`. */
function toolsOf(app: App, module: Module): Tool[] {
  const made = [...mcpTools(app, module), ...aiTools(app, module)];
  const rest = wrappedTools(app, module);
  return [...made, ...rest.filter(({ at }) => !made.some(({ work }) => isIn(work, at)))];
}

/** What a model can ask for: the tools of an MCP server and of the AI SDK, and `guardTool()`. */
export function toolWays(app: App, module: Module): Way[] {
  return toolsOf(app, module).flatMap(({ name, at, work, guards }) =>
    name === undefined
      ? []
      : [
          {
            kind: 'tool' as const,
            path: name,
            file: module.source.path,
            line: lineAt(module, at),
            starts: [nodeAt(module, name, work)],
            before: [],
            ...(guards && { guard: name }),
          },
        ],
  );
}

/** Where a tool is made that cannot be listed, for want of a name. */
export function unnamedTools(app: App): string[] {
  return [...app.modules.values()].flatMap((module) =>
    toolsOf(app, module)
      .filter(({ name }) => name === undefined)
      .map(({ at }) => `${module.source.path}:${lineAt(module, at)}`),
  );
}
