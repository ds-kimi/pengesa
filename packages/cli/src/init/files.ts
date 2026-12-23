import { existsSync } from 'node:fs';
import { join, posix } from 'node:path';
import type { Project } from '../project/detect.ts';
import { declares } from '../project/manifest.ts';
import {
  MCP_PRELOAD,
  MCP_PRELOAD_LINES,
  NEXT_INSTRUMENTATION,
  NEXT_INSTRUMENTATION_LINES,
  NEXT_PROXY,
  NEXT_PROXY_LINES,
  NODE_PRELOAD,
  NODE_PRELOAD_LINES,
} from './templates.ts';

/** One file `init` is responsible for. */
export interface EntryFile {
  /** Path to create, relative to the project root. */
  path: string;
  /** Other names under which the file already exists (`.js` for `.ts`...). */
  aliases: string[];
  content: string;
  /** What to add by hand when a file by that name is already there. */
  lines: string;
  /** Why the file is needed, in one line. */
  purpose: string;
}

const SCRIPT_EXTENSIONS = ['ts', 'js', 'mjs', 'mts', 'cjs', 'cts', 'tsx', 'jsx'];

function variants(dir: string, base: string): string[] {
  return SCRIPT_EXTENSIONS.map((ext) => posix.join(dir, `${base}.${ext}`));
}

/** Major version of an installed version or a declared range (`^15.1.0`). */
function major(version: string | undefined): number | undefined {
  const match = /^[^\d]{0,4}(\d{1,6})/.exec(version ?? '');
  return match ? Number(match[1]) : undefined;
}

/**
 * The proxy file for the installed Next: `proxy.ts` from 16 on, where
 * `middleware.ts` is deprecated; `middleware.ts` on 15. An app on 16 that
 * still has a `middleware` file keeps it, since Next refuses both. The export
 * is named after the file: Next runs no `proxy` out of a `middleware.ts`, and
 * version 15 reads no `proxy.ts` at all.
 */
function proxyFile(project: Project, ext: string): EntryFile {
  const { dir, root } = project;
  const kept = variants(dir, 'middleware').some((file) => existsSync(join(root, file)));
  const legacy = kept || (major(project.frameworkVersion) ?? 16) < 16;
  const name = legacy ? 'middleware' : 'proxy';
  return {
    path: posix.join(dir, `${name}.${ext}`),
    aliases: variants(dir, name),
    content: NEXT_PROXY.replace('__NAME__', name),
    lines: NEXT_PROXY_LINES.replace('__NAME__', name),
    purpose: 'request layer in front of the app on Edge and function hosts',
  };
}

/**
 * True for an MCP server that has no web framework: most of them talk to their
 * client on stdout, where one line of pengesa breaks the protocol.
 */
export function isMcpServer({ framework, manifest }: Project): boolean {
  const sdk = ['@modelcontextprotocol/sdk', '@modelcontextprotocol/server'];
  return framework === 'node' && sdk.some((name) => declares(manifest, name));
}

/** The files `init` writes for the project, in the order it reports them. */
export function entryFiles(project: Project, edge: boolean): EntryFile[] {
  const ext = project.typescript ? 'ts' : 'js';
  const mcp = isMcpServer(project);
  if (project.framework !== 'next')
    return [
      {
        path: 'pengesa.mjs',
        aliases: ['pengesa.mjs', 'pengesa.js', 'pengesa.cjs'],
        content: mcp ? MCP_PRELOAD : NODE_PRELOAD,
        lines: mcp ? MCP_PRELOAD_LINES : NODE_PRELOAD_LINES,
        purpose: 'loaded before the app with node --import',
      },
    ];
  const instrumentation: EntryFile = {
    path: posix.join(project.dir, `instrumentation.${ext}`),
    aliases: variants(project.dir, 'instrumentation'),
    content: NEXT_INSTRUMENTATION,
    lines: NEXT_INSTRUMENTATION_LINES,
    purpose: 'request layer at dispatch and the sink hooks, on the Node server',
  };
  return edge ? [instrumentation, proxyFile(project, ext)] : [instrumentation];
}
