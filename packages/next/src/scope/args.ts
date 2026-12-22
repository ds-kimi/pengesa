const FILE = typeof File === 'function' ? File : undefined;

/**
 * Form fields as a plain object. A repeated field becomes a list; a file
 * becomes its name, since its content is not something a schema or a sink
 * check reads as text.
 */
export function formObject(form: FormData): Record<string, unknown> {
  // A map first: on an object, a field named `__proto__` or `constructor` is
  // not where the schema and the sink checks look for it.
  const out = new Map<string, unknown>();
  for (const [key, raw] of form.entries()) {
    // Next adds its own `$ACTION_...` fields to a form posted without JavaScript.
    if (key.startsWith('$ACTION_')) continue;
    const value = FILE && raw instanceof FILE ? raw.name : raw;
    const known = out.get(key);
    if (known === undefined) out.set(key, value);
    else if (Array.isArray(known)) known.push(value);
    else out.set(key, [known, value]);
  }
  return Object.fromEntries(out);
}

/**
 * The argument a server action's input is read from, and the ones before
 * it. Next puts the form last: `useActionState` calls
 * `(previousState, formData)` and `.bind(null, id)` gives `(id, formData)`.
 * Without a form the first argument is the input.
 */
export function splitArgs(args: readonly unknown[]): { input: unknown; before: unknown[] } {
  const last = args[args.length - 1];
  if (args.length > 1 && last instanceof FormData)
    return { input: last, before: args.slice(0, -1) };
  return { input: args[0], before: [] };
}
