import type { StandardSchema } from '../../src/index.ts';

/**
 * A Standard Schema written by hand, so the tests depend on the interface
 * and not on one library: an object whose `name` is a non-empty string.
 */
export const nameSchema: StandardSchema<{ name: string }> = {
  '~standard': {
    version: 1,
    validate(value) {
      const name = (value as { name?: unknown } | null)?.name;
      if (typeof name === 'string' && name.length > 0) return { value: { name } };
      return { issues: [{ message: 'name must be a non-empty string', path: ['name'] }] };
    },
  },
};
