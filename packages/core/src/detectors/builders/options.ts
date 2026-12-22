import { isStringList, show } from '../../config/values.ts';
import { PengesaError } from '../../errors.ts';

/** What every ready-made detector takes. */
export interface BuilderOptions {
  /** Starts with `app.`, like the id of any detector. */
  id: string;
  /** Where it runs, as in `defineDetector`; every route when left out. */
  routes?: readonly string[];
  /** What goes wrong without it, for whoever reads the report. */
  why?: string;
}

/** Stops the application at startup: a detector built wrong would never find anything. */
export function refuse(id: string, problem: string): never {
  throw new PengesaError('PENGESA_CONFIG', `Invalid detectors:\n  - detector "${id}": ${problem}`);
}

/** The options a detector is declared with, without the ones left out. */
export function declared(
  options: BuilderOptions,
  why: string,
): { id: string; why: string; routes?: readonly string[] } {
  const { id, routes } = options;
  return { id, why: options.why ?? why, ...(routes && { routes }) };
}

/** A list of texts given as the option `name`; may be empty. */
export function textsOf(id: string, name: string, value: unknown): readonly string[] {
  if (!isStringList(value)) refuse(id, `${name} must be a list of texts (got ${show(value)})`);
  return value;
}

/** Lower-case field names. They are compared one by one with the parts of what is sent. */
export function fieldNames(id: string, value: unknown): ReadonlySet<string> {
  const names = textsOf(id, 'fields', value);
  const wrong = names.find((name) => /[[\].\s]/.test(name) || !name);
  if (wrong !== undefined) refuse(id, `field ${show(wrong)} must be one name, without a path`);
  return new Set(names.map((name) => name.toLowerCase()));
}
