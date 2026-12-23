import { describe, expect, it } from 'vitest';
import { buildMap } from '../../src/forge/map/build.ts';
import { json, project } from '../support/project.ts';

// A tool the map cannot list is told, never left out without a word.
const CALL = "exec('git diff ' + a)";
const HEAD = `import { exec } from 'node:child_process';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
const server = new McpServer({});
`;
const manifest = (...names: string[]) =>
  json({ name: 'x', dependencies: Object.fromEntries(names.map((name) => [name, '1.0.0'])) });
const APP = { 'package.json': manifest('@modelcontextprotocol/sdk', 'ai') };

describe('tools that were left out in silence', () => {
  it('are listed: a definition kept apart, and a class made from the server', () => {
    const ways = buildMap(
      project({
        ...APP,
        'ai.ts': `import { exec } from 'node:child_process';
import { tool } from 'ai';
const def = { inputSchema, execute: ({ a }) => ${CALL} };
const asked = { inputSchema };
export const kept = tool(def);
export const spread = tool({ ...def, description });
export const asks = tool(asked);
exports.given = tool(def);`,
        'mcp.ts': `${HEAD}class Mine extends McpServer {
  constructor() { super({}); this.registerTool('own', {}, ({ a }) => ${CALL}); }
}
new Mine().registerTool('from_class', {}, ({ a }) => ${CALL});
const mine = new Mine();
mine.registerTool('on_class', {}, ({ a }) => ${CALL});`,
      }),
      'x',
    ).ways;
    const ids = ['given', 'kept', 'on_class', 'own', 'spread'].map((name) => `tool ${name}`);
    expect(ways.filter(({ calls }) => calls.length).map(({ id }) => id)).toEqual(
      expect.arrayContaining(ids),
    );
    expect(ways.map(({ id }) => id)).not.toContain('tool asks');
  });

  it('are told, when only their place can be', () => {
    const files = {
      'a.ts': `${HEAD}server.registerTool(...one);`,
      'b.ts': `import { tool } from 'ai';\nexport default tool({ execute: () => 1 });`,
    };
    const { ways, blind } = buildMap(project({ ...APP, ...files }), 'x');
    expect(ways).toEqual([]);
    expect(blind.join()).toContain('are not listed: a.ts:4, b.ts:2.');
  });

  it.each(['fastmcp', 'mcp-handler', '@langchain/core'])(
    'are told of in an app with %s',
    (name) => {
      const { blind } = buildMap(project({ 'package.json': manifest(name), 'a.ts': '1' }), 'x');
      expect(blind.join()).toContain('What other code hands to a server or a model is not.');
    },
  );
});
