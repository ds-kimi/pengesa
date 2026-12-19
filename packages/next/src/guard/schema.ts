import { PengesaError } from '@pengesa/core';
import { formObject } from '../scope/args.ts';

/**
 * The part of Standard Schema (https://standardschema.dev) a guard uses.
 * zod, valibot and arktype implement it, so none of them is a dependency.
 */
export interface StandardSchema<Output = unknown> {
  readonly '~standard': {
    readonly version: 1;
    validate(
      value: unknown,
    ):
      | { value: Output; issues?: undefined }
      | { issues: readonly unknown[] }
      | Promise<{ value: Output; issues?: undefined } | { issues: readonly unknown[] }>;
  };
}

/** What a schema's output is, or `unknown` without a schema. */
export type InferOutput<S> = S extends StandardSchema<infer O> ? O : unknown;

/**
 * Validates `input` with `schema`. A `FormData` is turned into an object
 * first, so one schema serves a form and a direct call. Throws
 * `PENGESA_INVALID_INPUT` with the schema's issues when it refuses.
 */
export async function validate<S extends StandardSchema | undefined>(
  schema: S,
  input: unknown,
): Promise<InferOutput<S>> {
  const value = input instanceof FormData ? formObject(input) : input;
  if (!schema) return value as InferOutput<S>;
  const result = await schema['~standard'].validate(value);
  if (result.issues)
    throw new PengesaError(
      'PENGESA_INVALID_INPUT',
      'Input refused by the schema',
      undefined,
      result.issues,
    );
  return result.value as InferOutput<S>;
}
