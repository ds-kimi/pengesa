import { AsyncLocalStorage } from 'node:async_hooks';
import { exec, execFile, execSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { SecurityEvent } from '@pengesa/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { currentContext, guardTool, install, isBlockedError } from '../src/index.ts';

// guardTool(): what a model sends to a tool, checked at the calls the tool makes.

const events: SecurityEvent[] = [];
const errors: unknown[] = [];
install(
  { mode: 'block', rules: { 'shell.sink': 'block', 'path.sink': 'block' } },
  {
    log: false,
    sinks: [{ name: 'test', write: (e) => void events.push(e) }],
    onError: (e) => errors.push(e),
  },
);

const root = mkdtempSync(join(tmpdir(), 'pengesa-tools-'));
const MARK = join(root, 'ran');
const run = promisify(exec);
const runFile = promisify(execFile);

beforeEach(() => {
  events.length = 0;
});

/** The error a call was refused with, or undefined. */
async function refused(call: () => unknown): Promise<unknown> {
  try {
    await call();
  } catch (error) {
    if (isBlockedError(error)) return error;
    throw error;
  }
}

type Args = Record<string, string>;

// Tools as six advisories of 2026 describe them, with `echo` or `true` for the
// program they start. Each attack would leave the file `ran`.
const TOOLS = {
  'GHSA-jq3q-62jc-fqq9 code-review-mcp-server': {
    tool: guardTool('getLocalGitDiff', ({ folderPath, baseBranch }: Args) =>
      execSync(`cd "${folderPath}" && echo git diff ${baseBranch}...HEAD`),
    ),
    attacks: [
      { folderPath: root, baseBranch: `main; touch ${MARK} #` },
      { folderPath: root, baseBranch: `$(touch ${MARK})` },
      { folderPath: `${root}" && touch ${MARK} && echo "`, baseBranch: 'main' },
    ],
    normal: [
      { folderPath: root, baseBranch: 'main' },
      { folderPath: root, baseBranch: 'release/2026-12_a.b' },
    ],
  },
  'GHSA-8jx2-rhfh-q928 godot-mcp': {
    tool: guardTool('create_scene', ({ projectPath, sceneName }: Args) =>
      run(`echo godot --headless --path "${projectPath}" "${sceneName}"`),
    ),
    attacks: [
      { projectPath: `/games/$(touch ${MARK})`, sceneName: 'main' },
      { projectPath: '/games/one', sceneName: `a"; touch ${MARK}; "` },
    ],
    normal: [
      { projectPath: '/Users/ann/My Games/one (copy)', sceneName: 'scenes/main.tscn' },
      { projectPath: '/games/one', sceneName: "ann's level" },
      // In double quotes the shell keeps these backslashes as they are.
      { projectPath: 'C:\\Games\\one', sceneName: '\\d+' },
    ],
  },
  'GHSA-49mq-fc6q-3h46 token-optimizer-mcp': {
    tool: guardTool('smart_user', ({ username }: Args) =>
      run(`echo getent passwd "${username}" || echo "^${username}:"`),
    ),
    attacks: [{ username: `$(touch ${MARK})` }, { username: `\`touch ${MARK}\`` }],
    normal: [{ username: 'ann' }, { username: 'ann.lee-2' }, { username: "o'brien" }],
  },
  'GHSA-p4h8-56qp-hpgv mcp-ssh': {
    tool: guardTool('runRemoteCommand', ({ hostAlias }: Args) =>
      runFile('ssh', ['-G', hostAlias as string, 'uptime']),
    ),
    attacks: [{ hostAlias: `-oProxyCommand=touch ${MARK}` }],
    normal: [{ hostAlias: 'web-1' }, { hostAlias: 'ann@web-1.example.com' }],
  },
  'GHSA-vcv2-r9jh-99m5 agentic-flow': {
    tool: guardTool('agentic_flow_agent', ({ agent, task }: Args) =>
      execSync(`echo agentic-flow --agent "${agent}" --task "${task}"`),
    ),
    attacks: [{ agent: 'coder', task: `x"; touch ${MARK}; echo "` }],
    normal: [
      { agent: 'coder', task: "Fix the login page; it doesn't load & shows (404)" },
      { agent: 'reviewer', task: 'Compare a > b | c, then say why' },
    ],
  },
  // Windows in the advisory: there `cmd.exe` read the prompt. Here a shell does.
  'GHSA-4h5r-5jm8-jxjm gemini-mcp-tool': {
    tool: guardTool(
      'ask-gemini',
      ({ prompt }: Args) =>
        new Promise((resolve, reject) => {
          const child = spawn('echo', ['-p', `"${prompt}"`], { shell: true });
          child.on('close', resolve).on('error', reject);
        }),
    ),
    attacks: [{ prompt: `hi" & touch ${MARK} & "` }],
    normal: [{ prompt: 'What does x mean in this file?' }, { prompt: "It's (a) test; isn't it?" }],
  },
};

describe.each(Object.entries(TOOLS))('%s', (_, { tool, attacks, normal }) => {
  const call = tool as (args: Args) => unknown;

  it.each<Args>(attacks)('stops %j', async (args) => {
    expect(await refused(() => call(args))).toBeDefined();
    expect(events).toHaveLength(1);
    expect(events[0]?.request.method).toBe('JOB');
    expect(existsSync(MARK)).toBe(false);
  });

  it.each<Args>(normal)('leaves %j alone', async (args) => {
    expect(await refused(() => call(args))).toBeUndefined();
    expect(events).toEqual([]);
  });
});

describe('a path from a model', () => {
  const read = guardTool('read', ({ path }: { path: string }) => readFileSync(path, 'utf8'));
  const readIn = guardTool('read_in', ({ name }: { name: string }) =>
    readFileSync(`${root}/notes/${name}`, 'utf8'),
  );
  const file = join(root, 'a.txt');
  writeFileSync(file, 'text');
  writeFileSync(join(root, '.env'), 'KEY=1');

  it('may name a file from the root, which is how a tool is told where to look', async () => {
    expect(read({ path: file })).toBe('text');
    expect(events).toEqual([]);
  });

  it('may not climb out of a folder, nor name a file of secrets', async () => {
    expect(await refused(() => readIn({ name: '../a.txt' }))).toBeDefined();
    expect(await refused(() => read({ path: join(root, '.env') }))).toBeDefined();
    expect(events.map((e) => e.request.path)).toEqual(['/read_in', '/read']);
  });

  it('is still refused in a job, where nobody gives a path', async () => {
    const { guardJob, untrusted } = await import('../src/index.ts');
    const job = guardJob('import', (path: string) => readFileSync(untrusted(path), 'utf8'));
    expect(await refused(() => job(file))).toBeDefined();
  });
});

describe('guardTool() as a function', () => {
  it('hands on every argument, `this` and what the tool returns', async () => {
    const extra = { sessionId: 's' };
    const tool = guardTool('all', function (this: unknown, ...args: unknown[]) {
      return [this, ...args, currentContext()?.job];
    });
    const args = { a: 1 };
    expect(tool.call('me', args, extra)).toEqual(['me', args, extra, 'all']);
    const failure = new Error('no');
    await expect(guardTool('fails', () => Promise.reject(failure))()).rejects.toBe(failure);
  });

  it('marks what the model sent, and not the state the MCP SDK gives in its place', () => {
    const marked = guardTool('marked', (..._: unknown[]) => currentContext()?.stored?.size ?? 0);
    const { signal } = new AbortController();
    expect(marked({ a: 'x' }, { signal, sessionId: 's' })).toBe(2);
    expect(marked({ signal, sessionId: 's' })).toBe(0);
    expect(marked({ mcpReq: { signal, id: 1 }, sessionId: 's' })).toBe(0);
    expect(marked({ signal: 'x', mcpReq: { signal: 'y' } })).toBeGreaterThan(0);
    // A loop written by hand, with its own signal beside what the model sent.
    expect(marked({ query: 'x', signal })).toBe(3);
    expect([marked(), marked(null), marked('text')]).toEqual([0, 0, 1]);
  });

  it('checks a tool that answers in parts, whose code runs after it returned', async () => {
    const parts = guardTool('parts', async function* ({ a }: { a: string }) {
      yield 'begins';
      yield (await run(`echo ${a}`)).stdout;
    });
    const seen: string[] = [];
    for await (const part of parts({ a: 'one' })) seen.push(part.trimEnd());
    expect(seen).toEqual(['begins', 'one']);
    const attack = async () => {
      for await (const part of parts({ a: `one; touch ${MARK}` })) seen.push(part);
    };
    expect(await refused(attack)).toBeDefined();
    expect(existsSync(MARK)).toBe(false);
  });

  it('checks a tool called by one that answers in parts, and leaves the contexts of the app', () => {
    const app = new AsyncLocalStorage<string>();
    const outer = guardTool('outer', function* ({ a }: { a: string }) {
      yield app.getStore();
      yield guardTool('inner', (_: object) => execSync(`echo ${a}`))({ b: 'x' });
    });
    const parts = outer({ a: `one; touch ${MARK}` });
    expect(app.run('caller', () => parts.next().value)).toBe('caller');
    expect(() => parts.next()).toThrow(/shell\.sink/);
    expect(existsSync(MARK)).toBe(false);
  });

  it('has the name and the parameters of the handler', () => {
    const { name, length } = guardTool('two', function two(_a: string, _b: string) {});
    expect([name, length]).toEqual(['two', 2]);
  });

  it('keeps two calls that go on at the same time apart', async () => {
    const tool = guardTool('waits', async ({ a, b }: { a: string; b: string }) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return run(`echo ${b}`).then(() => a);
    });
    const attack = `x; touch ${MARK}`;
    const [first, second] = await Promise.all([
      refused(() => tool({ a: 'x', b: attack })),
      // Its own text is another one: what the first was sent is not looked for here.
      refused(() => tool({ a: 'y', b: 'z; true' })),
    ]);
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(events).toHaveLength(2);
    expect(errors).toEqual([]);
  });
});
