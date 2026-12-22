import { trimSlashes } from './send.ts';
import { CUT, type HttpRequest, type Prompt, type Provider, THINKING_TOKENS } from './types.ts';

export const ANTHROPIC_DEFAULT_MODEL = 'claude-opus-5-5';
const API_VERSION = '2026-10-21';

// Attack payloads are what this tool sends, and a safety classifier may
// decline them. On these models the API can re-run a declined request on a
// fallback model inside the same call; others do not accept the parameter.
const FALLBACK_MODELS = new Set([
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-fable-5',
  'claude-opus-5-6',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-6',
  'claude-sonnet-5-5',
]);

export interface AnthropicOptions {
  model?: string | undefined;
  /** Sent as `x-api-key` (`ANTHROPIC_API_KEY`). */
  apiKey?: string | undefined;
  /** Sent as a bearer token when there is no key (`ANTHROPIC_AUTH_TOKEN`). */
  authToken?: string | undefined;
  /** Default `https://api.anthropic.com`. */
  baseUrl?: string | undefined;
}

function readText(response: unknown): string {
  const message = response as {
    stop_reason?: string;
    content?: ({ type?: string; text?: string } | null)[];
  } | null;
  if (message?.stop_reason === 'refusal') throw new Error('the model declined this request');
  const text = (Array.isArray(message?.content) ? message.content : [])
    .map((block) => (block?.type === 'text' && typeof block.text === 'string' ? block.text : ''))
    .join('');
  if (!text) throw new Error('the model returned no text');
  return message?.stop_reason === 'max_tokens' ? text + CUT : text;
}

/** The Anthropic Messages API (`POST /v1/messages`). */
export function anthropicProvider(options: AnthropicOptions): Provider {
  const model = options.model ?? ANTHROPIC_DEFAULT_MODEL;
  const base = trimSlashes(options.baseUrl ?? 'https://api.anthropic.com');
  const build = (prompt: Prompt): HttpRequest => {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'anthropic-version': API_VERSION,
    };
    if (options.apiKey) headers['x-api-key'] = options.apiKey;
    else if (options.authToken) headers.authorization = `Bearer ${options.authToken}`;
    const body: Record<string, unknown> = {
      model,
      max_tokens: prompt.maxTokens + THINKING_TOKENS,
      system: prompt.system,
      messages: [{ role: 'user', content: prompt.user }],
    };
    if (FALLBACK_MODELS.has(model)) {
      headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
      body.fallbacks = 'default';
    }
    return { url: `${base}/v1/messages`, headers, body };
  };
  return { name: 'anthropic', model, build, read: readText };
}
