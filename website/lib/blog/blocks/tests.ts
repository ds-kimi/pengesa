/** Says what an attribute has to be, or nothing when it is that. */
export type Test = (value: unknown) => string | undefined;

export const text: Test = (value) =>
  typeof value === 'string' && value.trim() ? undefined : 'has to be a text';

export const number: Test = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? undefined : 'has to be a number: {3}';

export const yes: Test = (value) => (value === true ? undefined : 'is written alone, without =');

export function oneOf(...words: string[]): Test {
  return (value) =>
    words.includes(String(value)) ? undefined : `has to be one of ${words.join(', ')}`;
}

/** A short list of objects that hold these fields and no other. */
export function listOf(fields: Record<string, Test>, most = 6): Test {
  const names = Object.keys(fields);
  return (value) => {
    const all: unknown[] = Array.isArray(value) ? value : [];
    const good = all.every(
      (one) =>
        typeof one === 'object' &&
        one !== null &&
        Object.keys(one).every((name) => names.includes(name)) &&
        names.every((name) => !fields[name]?.((one as Record<string, unknown>)[name])),
    );
    return good && all.length > 0 && all.length <= most
      ? undefined
      : `has to be a list of 1 to ${most} { ${names.join(', ')} }`;
  };
}
