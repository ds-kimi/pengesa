import { ANTHROPIC_DEFAULT_MODEL, anthropicProvider } from './anthropic.ts';
import { openAiProvider } from './openai.ts';
import type { Provider } from './types.ts';

export type Env = Readonly<Record<string, string | undefined>>;

export interface ProviderChoice {
  /** `anthropic`, `openai` or `ollama`. */
  provider?: string | undefined;
  model?: string | undefined;
  baseUrl?: string | undefined;
}

export const OLLAMA_URL = 'http://127.0.0.1:11434/v1';

function needModel(name: string, model: string | undefined): string {
  if (!model) throw new Error(`${name} needs a model: pass --model or set PENGESA_AI_MODEL`);
  return model;
}

function pick(choice: ProviderChoice, env: Env): string {
  const named = choice.provider || env.PENGESA_AI_PROVIDER;
  if (named) return named;
  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN) return 'anthropic';
  if (env.OPENAI_API_KEY) return 'openai';
  throw new Error(
    'no AI provider configured: set ANTHROPIC_API_KEY, or OPENAI_API_KEY, or PENGESA_AI_PROVIDER=ollama with PENGESA_AI_MODEL',
  );
}

/**
 * The provider the user chose, from flags first, then the environment.
 * Nothing is chosen silently: with no key and no provider named, it throws
 * with what to set. An empty variable, as a `.env` file leaves one, is not set.
 */
export function resolveProvider(choice: ProviderChoice, env: Env): Provider {
  const name = pick(choice, env);
  const model = choice.model || env.PENGESA_AI_MODEL || undefined;
  const baseUrl = choice.baseUrl || env.PENGESA_AI_BASE_URL || undefined;
  if (name === 'anthropic') {
    if (!env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN)
      throw new Error('anthropic needs ANTHROPIC_API_KEY (or ANTHROPIC_AUTH_TOKEN)');
    return anthropicProvider({
      model: model ?? ANTHROPIC_DEFAULT_MODEL,
      apiKey: env.ANTHROPIC_API_KEY,
      authToken: env.ANTHROPIC_AUTH_TOKEN,
      baseUrl,
    });
  }
  if (name === 'openai') {
    if (!env.OPENAI_API_KEY && !baseUrl) throw new Error('openai needs OPENAI_API_KEY');
    const url = baseUrl ?? (env.OPENAI_BASE_URL || 'https://api.openai.com/v1');
    return openAiProvider({
      model: needModel(name, model),
      apiKey: env.OPENAI_API_KEY,
      baseUrl: url,
    });
  }
  if (name === 'ollama') {
    return openAiProvider({ name, model: needModel(name, model), baseUrl: baseUrl ?? OLLAMA_URL });
  }
  throw new Error(`unknown AI provider "${name}": use anthropic, openai or ollama`);
}
