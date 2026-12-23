import type { App } from '../../modules/load.ts';

/** What gives tools to a model or to its client. Most have a way of their own to take them. */
const TOOLS = [
  '@modelcontextprotocol/sdk',
  '@modelcontextprotocol/server',
  'ai',
  'fastmcp',
  'mcp-handler',
  '@vercel/mcp-adapter',
  'mcp-framework',
  'langchain',
  '@langchain/core',
  '@openai/agents',
  '@mastra/core',
  '@anthropic-ai/claude-agent-sdk',
];

/** What an app with tools is told of those the map cannot list. */
export function toolsBlind({ packages }: App): Array<{ line: string }> {
  const hasTools = packages.some(({ uses }) => TOOLS.some((name) => Object.hasOwn(uses, name)));
  const line =
    'Tools of a model are listed where registerTool(), tool() or guardTool() is called with a name. What other code hands to a server or a model is not.';
  return hasTools ? [{ line }] : [];
}
