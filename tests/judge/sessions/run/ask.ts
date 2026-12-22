import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Prompt } from '../../../../packages/ai/src/index.ts';

/** One answer of the model, with what it took. */
export interface Answer {
  text: string;
  /** From the request to the last word, without the start of the command line. */
  ms: number;
  usd: number;
  tokensIn: number;
  tokensOut: number;
  /** Set when there is no answer: a refusal, an error. */
  failed?: string;
}

const CACHE = join(import.meta.dirname, '../../../../node_modules/.cache/pengesa/judge');
const AT_ONCE = 2;

/** Runs at most `AT_ONCE` pieces of work together. */
function limited(): <T>(work: () => Promise<T>) => Promise<T> {
  const waiting: (() => void)[] = [];
  let running = 0;
  return async (work) => {
    if (running >= AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
    running++;
    try {
      return await work();
    } finally {
      running--;
      waiting.shift()?.();
    }
  };
}

interface Printed {
  result?: string;
  is_error?: boolean;
  duration_api_ms?: number;
  total_cost_usd?: number;
  usage?: Record<string, number>;
}

function read(stdout: string): Answer {
  const out = JSON.parse(stdout) as Printed;
  const {
    input_tokens = 0,
    cache_creation_input_tokens = 0,
    cache_read_input_tokens = 0,
  } = out.usage ?? {};
  const answer: Answer = {
    text: out.result ?? '',
    ms: out.duration_api_ms ?? 0,
    usd: out.total_cost_usd ?? 0,
    tokensIn: input_tokens + cache_creation_input_tokens + cache_read_input_tokens,
    tokensOut: out.usage?.output_tokens ?? 0,
  };
  if (out.is_error) answer.failed = answer.text.slice(0, 200) || 'error';
  return answer;
}

/** One question through the command line of Claude Code: no tools, no settings, an empty folder. */
function askCli(model: string, prompt: Prompt, cwd: string): Promise<Answer> {
  const args = ['-p', '--model', model, '--system-prompt', prompt.system, '--tools', ''];
  args.push('--setting-sources', '', '--strict-mcp-config', '--no-session-persistence');
  args.push('--output-format', 'json');
  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, {
      cwd,
      stdio: ['pipe', 'pipe', 'ignore'],
      timeout: 90_000,
    });
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
    });
    child.on('error', reject);
    child.on('close', () => {
      try {
        resolve(read(out));
      } catch {
        resolve({ text: '', ms: 0, usd: 0, tokensIn: 0, tokensOut: 0, failed: 'no output' });
      }
    });
    child.stdin.end(prompt.user);
  });
}

/**
 * Asks `model`, and keeps every answer on disk under its exact prompt: a
 * second run with the same prompt costs nothing and gives the same table.
 */
export function createAsk(model: string): (prompt: Prompt) => Promise<Answer> {
  mkdirSync(CACHE, { recursive: true });
  const cwd = mkdtempSync(join(tmpdir(), 'pengesa-judge-'));
  const slot = limited();
  return async (prompt) => {
    const key = createHash('sha256')
      .update(JSON.stringify([model, prompt]))
      .digest('hex');
    const file = join(CACHE, `${key.slice(0, 32)}.json`);
    if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as Answer;
    const answer = await slot(() => askCli(model, prompt, cwd));
    if (!answer.failed) writeFileSync(file, JSON.stringify(answer));
    return answer;
  };
}
