import { type ChildProcess, execFileSync, execSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SecurityEvent } from '@pengesa/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { guardTool, install } from '../../src/index.ts';
import { type Loaded, loaderOf } from '../support/load.ts';

// guardTool() on real tools: MCP servers over stdin, on both versions of the
// SDK, and over HTTP, with the official client, then the AI SDK.

const root = mkdtempSync(join(tmpdir(), 'pengesa-mcp-'));
const load = loaderOf(root);
const MARK = join(root, 'ran');
const ATTACK = `main; touch ${MARK}`;
const SERVER = join(import.meta.dirname, '..', 'support', 'mcp-server.ts');
const V1 = '@modelcontextprotocol/sdk';
const V2 = '@modelcontextprotocol/server';
const started: ChildProcess[] = [];
// `npm` is a `.cmd` file on Windows, which only a shell starts.
const shell = process.platform === 'win32';

beforeAll(() => {
  writeFileSync(join(root, 'package.json'), '{"private":true}');
  const names = [`${V1}@1.32.3`, `${V2}@2.6.0`, 'ai@7.1.18', 'zod@4'];
  const flags = ['--no-audit', '--no-fund', '--prefer-offline', '--ignore-scripts'];
  execFileSync('npm', ['install', ...flags, ...names], { cwd: root, shell });
});

afterAll(() => {
  for (const child of started) child.kill();
  rmSync(root, { recursive: true, force: true });
});

function start(...args: string[]) {
  const child = spawn(process.execPath, [SERVER, root, ...args]);
  started.push(child);
  const out = { stdout: '', stderr: '' };
  child.stdout.on('data', (data) => (out.stdout += data));
  child.stderr.on('data', (data) => (out.stderr += data));
  return { child, out };
}

/** Uses the tools as a model would, and says what came back. */
async function useTools(transport: Loaded) {
  const { Client } = await load(`${V1}/client/index.js`);
  const client = new Client({ name: 'test', version: '1.0.0' });
  const unread: unknown[] = [];
  client.onerror = (error: unknown) => unread.push(error);
  await client.connect(transport);
  const call = async (name: string, args = {}) => {
    const { content, isError } = await client.callTool({ name, arguments: args });
    return `${isError ? 'error: ' : ''}${content[0].text.trim()}`;
  };
  const answers = [
    await call('get_diff', { branch: 'feature/a-b' }),
    await call('get_diff', { branch: ATTACK }),
    await call('no_arguments'),
  ];
  await client.close();
  return { answers, unread };
}

const EXPECTED = [
  'diff feature/a-b',
  expect.stringMatching(/^error: .*Blocked by pengesa \(shell\.sink\)/),
  'none',
];

describe('an MCP server over stdin', () => {
  it.each([V1, V2])('answers the official client, attack included: %s', async (sdk) => {
    const { StdioClientTransport } = await load(`${V1}/client/stdio.js`);
    const args = [SERVER, root, sdk, 'stdin'];
    const { answers, unread } = await useTools(
      new StdioClientTransport({ command: process.execPath, args, stderr: 'ignore' }),
    );
    expect(answers).toEqual(EXPECTED);
    expect(unread).toEqual([]);
    expect(existsSync(MARK)).toBe(false);
  });

  it.each([V1, V2])('writes nothing but the protocol on stdout: %s', async (sdk) => {
    const { child, out } = start(sdk, 'stdin');
    const send = (message: object) =>
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
    const clientInfo = { name: 'raw', version: '1' };
    const params = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo };
    send({ id: 1, method: 'initialize', params });
    send({ method: 'notifications/initialized' });
    const call = { name: 'get_diff', arguments: { branch: ATTACK } };
    send({ id: 2, method: 'tools/call', params: call });
    await expect.poll(() => out.stdout, { timeout: 20_000 }).toContain('"id":2');
    child.kill();
    await once(child, 'exit');
    const lines = out.stdout.trim().split('\n');
    expect(lines.map((line) => JSON.parse(line))).toEqual([
      expect.objectContaining({ jsonrpc: '2.0', id: 1 }),
      expect.objectContaining({ jsonrpc: '2.0', id: 2 }),
    ]);
    // The start-up line and the event are where they were sent, and no advice about stdout.
    expect(out.stderr).toContain('[pengesa] mode block');
    expect(out.stderr.match(/"path":"\/get_diff"/g)).toHaveLength(1);
    expect(out.stderr).not.toContain('guardTool:');
  });
});

describe('an MCP server over HTTP', () => {
  it('stops the attack once, though the request and the tool both hold it', async () => {
    const { out } = start(V1, 'http');
    await expect.poll(() => out.stdout, { timeout: 20_000 }).toMatch(/^\d+\n/);
    const { StreamableHTTPClientTransport } = await load(`${V1}/client/streamableHttp.js`);
    const url = new URL(`http://127.0.0.1:${out.stdout.trim()}/mcp`);
    const { answers, unread } = await useTools(new StreamableHTTPClientTransport(url));
    expect(answers).toEqual(EXPECTED);
    expect(unread).toEqual([]);
    expect(existsSync(MARK)).toBe(false);
    expect(out.stderr.match(/\{"pengesa":/g)).toHaveLength(1);
  });
});

describe('tools of the AI SDK', () => {
  const events: SecurityEvent[] = [];

  /** Runs a model that asks for `branch` once, then says it is done. */
  async function ask(branch: string, execute: Loaded) {
    const { generateText, tool, isStepCount } = await load('ai');
    const { MockLanguageModelV4, mockValues } = await load('ai/test');
    const { z } = await load('zod');
    const usage = { inputTokens: { total: 1 }, outputTokens: { total: 1 } };
    const input = JSON.stringify({ branch });
    const asks = { type: 'tool-call', toolCallId: '1', toolName: 'get_diff', input };
    const answer = (content: object, unified: string) => ({
      ...{ content: [content], usage, warnings: [] },
      finishReason: { unified, raw: unified },
    });
    const next = mockValues(
      answer(asks, 'tool-calls'),
      answer({ type: 'text', text: 'done' }, 'stop'),
    );
    const model = new MockLanguageModelV4({ doGenerate: async () => next() });
    const get_diff = tool({ inputSchema: z.object({ branch: z.string() }), execute });
    const { steps } = await generateText({
      ...{ model, prompt: 'diff', tools: { get_diff }, stopWhen: isStepCount(2) },
    });
    return steps[0].content.at(-1);
  }

  const diff = (branch: string) => execSync(`echo diff ${branch}`, { encoding: 'utf8' }).trim();

  it.each([
    ['returns', guardTool('get_diff', async (args: Loaded) => diff(args.branch))],
    [
      'answers in parts',
      guardTool('get_diff', async function* (args: Loaded) {
        yield 'begins';
        yield diff(args.branch);
      }),
    ],
  ])('are checked when the tool %s', async (_, execute) => {
    install(
      { mode: 'block', rules: { 'shell.sink': 'block' } },
      { log: false, sinks: [{ name: 'test', write: (e) => void events.push(e) }] },
    );
    events.length = 0;
    expect(await ask('feature/a-b', execute)).toMatchObject({
      ...{ type: 'tool-result', output: 'diff feature/a-b' },
    });
    expect(events).toEqual([]);
    expect(await ask(ATTACK, execute)).toMatchObject({
      ...{ type: 'tool-error', error: { code: 'PENGESA_BLOCKED' } },
    });
    expect(events).toHaveLength(1);
    expect(existsSync(MARK)).toBe(false);
  });
});
