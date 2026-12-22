import { trimSlashes } from './send.ts';
import { CUT, type HttpRequest, type Prompt, type Provider, THINKING_TOKENS } from './types.ts';

export interface OpenAiOptions {
  /** Required: model names differ on every server that speaks this API. */
  model: string;
  /** Sent as a bearer token. Local servers (Ollama) need none. */
  apiKey?: string | undefined;
  /** Base of the API, up to `/v1`. */
  baseUrl: string;
  /** Name shown in output. Default `openai`. */
  name?: string | undefined;
}

function readText(response: unknown): string {
  const choice = (
    response as { choices?: { message?: { content?: unknown }; finish_reason?: string }[] } | null
  )?.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content !== 'string' || !content) {
    throw new Error(
      `the model returned no text${choice?.finish_reason ? ` (${choice.finish_reason})` : ''}`,
    );
  }
  return choice?.finish_reason === 'length' ? content + CUT : content;
}

// OpenAI's models that reason refuse `max_tokens`, and count their reasoning in
// the other limit. Other servers may know only the first, and refuse a limit
// larger than the context of a small model.
function limitOf(base: string, answer: number): Record<string, number> {
  if (!base.startsWith('https://api.openai.com/')) return { max_tokens: answer };
  // 16,384 is the most that `gpt-4o` accepts.
  return { max_completion_tokens: Math.min(16_384, answer + THINKING_TOKENS) };
}

/**
 * Any server that speaks the OpenAI chat completions API
 * (`POST {baseUrl}/chat/completions`): OpenAI itself, Ollama, vLLM,
 * LM Studio and most gateways.
 */
export function openAiProvider(options: OpenAiOptions): Provider {
  const base = trimSlashes(options.baseUrl);
  const build = (prompt: Prompt): HttpRequest => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (options.apiKey) headers.authorization = `Bearer ${options.apiKey}`;
    return {
      url: `${base}/chat/completions`,
      headers,
      body: {
        model: options.model,
        ...limitOf(base, prompt.maxTokens),
        messages: [
          { role: 'system', content: prompt.system },
          { role: 'user', content: prompt.user },
        ],
      },
    };
  };
  return { name: options.name ?? 'openai', model: options.model, build, read: readText };
}
