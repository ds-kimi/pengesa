import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildMap } from '../../src/forge/map/build.ts';
import type { ForgeMap } from '../../src/forge/map/types.ts';
import { cli, json, project } from '../support/project.ts';

// The tools a model can call, as ways in: those of an MCP server, those of the
// AI SDK and those in guardTool().
const CALL = "exec('git diff ' + a)";
const HEAD = `import { exec } from 'node:child_process';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
`;

const appOf = (files: Record<string, string>) => {
  const names = ['@modelcontextprotocol/sdk', 'ai', 'pengesa', 'langchain'];
  const dependencies = Object.fromEntries(names.map((name) => [name, '1.0.0']));
  return project({ 'package.json': json({ dependencies }), ...files });
};
const mapOf = (files: Record<string, string>): ForgeMap => buildMap(appOf(files), 'x');
const seen = ({ ways }: ForgeMap) =>
  ways.map(({ id, calls }) => id + (calls.length ? '!' : '')).sort();
const unnamed = ({ blind }: ForgeMap) =>
  blind.filter((line) => line.startsWith('Tools for a model'));

describe('tools of an MCP server', () => {
  it('are found on the server, in a function it is given to, and in a field', () => {
    const map = mapOf({
      'a.ts': `${HEAD}import { register } from './b';
const server = new McpServer({ name: 'x', version: '1' });
const NAME = 'by_constant';
server.registerTool('get_diff', { inputSchema }, async ({ a }) => ${CALL});
server.registerTool(NAME, {}, guardTool('other', async ({ a }) => ${CALL}));
server.tool('older', 'says', { a: z.string() }, async ({ a }) => ${CALL});
server.registerTool('quiet', {}, () => 1);
register(server);`,
      'b.ts': `${HEAD}const run = async ({ a }) => ${CALL};
export function register(server: McpServer) {
  server.registerTool('handed', {}, run);
}
class Git {
  private server: McpServer;
  constructor() { this.server = new McpServer({}); }
  start() { this.server.registerTool('in_field', {}, ({ a }) => ${CALL}); }
}`,
    });
    expect(seen(map)).toEqual([
      'tool by_constant!',
      'tool get_diff!',
      'tool handed!',
      'tool in_field!',
      'tool older!',
      'tool quiet',
    ]);
    expect(unnamed(map)).toEqual([]);
  });

  it('are found in compiled code, which imports no type', () => {
    const map = mapOf({
      'echo.js': `import { exec } from 'node:child_process';
const name = 'echo';
export const registerEcho = (server) => {
  server.registerTool(name, {}, async ({ a }) => ${CALL});
  server.tool('plain', () => ${CALL});
};`,
    });
    expect(seen(map)).toEqual(['tool echo!']);
    expect(map.blind.join()).toContain('What other code hands to a server or a model is not.');
  });

  it('are said not to be listed when their name is not written there', () => {
    const map = mapOf({
      'a.ts': `${HEAD}const server = new McpServer({});
for (const one of all) server.registerTool(one.name, {}, one.run);
server.registerTool(\`x_\${y}\`, {}, () => ${CALL});`,
      'low.ts': `import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
const server = new Server({});
server.setRequestHandler(ListToolsRequestSchema, async () => []);
server.setRequestHandler(CallToolRequestSchema, async (request) => ${CALL});`,
    });
    expect(seen(map)).toEqual([]);
    expect(unnamed(map)).toEqual([
      'Tools for a model with no name written there, or all in one handler, are not listed: a.ts:4, a.ts:5, low.ts:5.',
    ]);
  });

  it('are not made up from what has the same names', () => {
    const map = mapOf({
      'a.ts': `import { exec } from 'node:child_process';
import { tool } from './mine';
class Box { registerTool(name, run) {} tool(name, run) {} }
const box = new Box();
box.registerTool('hammer', () => ${CALL});
tool({ execute: () => ${CALL} });
app.tool('saw', () => ${CALL});`,
      'b.ts': `${HEAD}import { Kit } from 'kit';
class Box { tool(name, run) {} }
const box = new Box();
const kit = new Kit();
box.tool('hammer', () => ${CALL});
kit.tool('saw', () => ${CALL});`,
      'mine.ts': 'export const tool = (x) => x;',
    });
    expect(seen(map)).toEqual([]);
    expect(unnamed(map)).toEqual([]);
  });
});

describe('tools of the AI SDK and of guardTool()', () => {
  it('have the name they are kept under, when the app runs them', () => {
    const map = mapOf({
      'a.ts': `import { exec } from 'node:child_process';
import { tool as make, generateText } from 'ai';
import * as sdk from 'ai';
const weather = make({ inputSchema, execute: async ({ a }) => ${CALL} });
generateText({ tools: {
  weather,
  diff: make({ inputSchema, async execute({ a }) { return ${CALL}; } }),
  'log-of': sdk.tool({ execute: guardTool('log-of', ({ a }) => ${CALL}) }),
  asks: make({ inputSchema, outputSchema: { execute: 1 } }),
} });
list.push(make({ execute: ({ a }) => ${CALL} }));`,
    });
    expect(seen(map)).toEqual(['tool diff!', 'tool log-of!', 'tool weather!']);
    expect(unnamed(map)).toHaveLength(1);
  });

  it('are found in guardTool() alone, for any other library', () => {
    const map = mapOf({
      'a.ts': `import { exec } from 'node:child_process';
import { guardTool } from 'pengesa/node';
import { DynamicTool } from 'langchain';
new DynamicTool({ func: guardTool('search', async (a) => ${CALL}) });`,
    });
    expect(seen(map)).toEqual(['tool search!']);
  });
});

describe('a new tool', () => {
  it('is shown first, counted, and asked about', async () => {
    const root = appOf({
      'a.ts': `${HEAD}const server = new McpServer({});
server.registerTool('get_diff', {}, async ({ a }) => ${CALL});`,
    });
    const { stdout } = await cli(root, 'forge', 'map', '--lock');
    expect(stdout).toContain('1');
    const map = await cli(root, 'forge', 'map', '--no-write');
    expect(map.stdout).toContain('1 way into this app: 1 tool');
    expect(map.stdout).toContain('tool get_diff');
    const file = join(root, 'a.ts');
    const more = `\nserver.registerTool('get_log', {}, async ({ a }) => ${CALL});`;
    writeFileSync(file, readFileSync(file, 'utf8') + more);
    const changed = await cli(root, 'forge', 'map', '--changed');
    expect(changed.stdout).toContain('tool get_log');
    expect(changed.stdout).not.toContain('tool get_diff');
  });
});
