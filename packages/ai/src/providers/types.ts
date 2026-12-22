/** What a task asks of a model: instructions, and the data to work on. */
export interface Prompt {
  system: string;
  user: string;
  maxTokens: number;
}

/** An HTTP request ready to send; `--dry-run` prints it instead. */
export interface HttpRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** The part of `fetch` the providers use, so tests can pass their own. */
export type AiFetch = (
  url: string,
  init: { method: 'POST'; headers: Record<string, string>; body: string; redirect: 'error' },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

/**
 * One model behind one HTTP API. No SDK: the published package has no
 * dependencies, and two request shapes cover every provider supported.
 */
export interface Provider {
  readonly name: string;
  readonly model: string;
  build(prompt: Prompt): HttpRequest;
  /** The model's text, or a thrown error saying why there is none. */
  read(response: unknown): string;
}

/** Header names whose values never appear in a dry run. */
export const SECRET_HEADERS: ReadonlySet<string> = new Set(['x-api-key', 'authorization']);
