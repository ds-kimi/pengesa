// A small MCP server, started by the end-to-end test with the folder where the
// SDK is installed, the package to use and what it talks over. Its tool pastes
// what the model sent into a command.
import { execSync } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { stdoutSink } from '@pengesa/core';
import { guardTool, install } from '../../src/index.ts';
import { loaderOf } from './load.ts';

const [root = '', sdk = '', over = ''] = process.argv.slice(2);
const load = loaderOf(root);

install(
  { mode: 'block', rules: { 'shell.sink': 'block' } },
  { log: console.error, sinks: [stdoutSink(console.error)] },
);

const isFirst = sdk === '@modelcontextprotocol/sdk';
const { McpServer } = await load(isFirst ? `${sdk}/server/mcp.js` : sdk);
const { z } = await load('zod');

function serverWithTools() {
  const server = new McpServer({ name: 'test', version: '1.0.0' });
  const said = (text: string) => ({ content: [{ type: 'text', text }] });
  const inputSchema = z.object({ branch: z.string() });
  server.registerTool(
    'get_diff',
    { description: 'Says a branch', inputSchema },
    guardTool('get_diff', async ({ branch }: { branch: string }) =>
      said(execSync(`echo diff ${branch}`, { encoding: 'utf8' })),
    ),
  );
  server.registerTool(
    'no_arguments',
    { description: 'Takes none' },
    guardTool('no_arguments', async () => said(execSync('echo none', { encoding: 'utf8' }))),
  );
  return server;
}

if (over === 'stdin') {
  const from = await load(`${sdk}/${isFirst ? 'server/stdio.js' : 'stdio'}`);
  await serverWithTools().connect(new from.StdioServerTransport());
} else {
  const from = await load(`${sdk}/server/streamableHttp.js`);
  const http = createServer(async (req, res) => {
    const transport = new from.StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await serverWithTools().connect(transport);
    await transport.handleRequest(req, res);
  });
  http.listen(0, '127.0.0.1', () => console.log((http.address() as AddressInfo).port));
}
