// What a route of a detector does not take: `defineDetector` refuses it, or it would match nothing.
const FOREIGN = /[()[\]{}?\\%^$+|]/;

/**
 * `/users/:id` as a detector writes it: `/users/*`, and `/files/**` for a
 * path that takes the rest. Undefined when a detector cannot say it: a
 * pattern that never matches would look like a watched route.
 */
export function patternOf({ method, path }: { method?: string; path: string }): string | undefined {
  if (!method) return undefined;
  const parts = path.split('/').map((part, i, all) => {
    if (part.startsWith('*')) return i === all.length - 1 ? '**' : '*';
    // `:id?` may be absent, which one pattern cannot say.
    return part.includes(':') && !part.endsWith('?') ? '*' : part;
  });
  const pattern = parts.join('/');
  if (FOREIGN.test(pattern) || parts.some((part) => /[^*]\*|\*[^*]/.test(part))) return undefined;
  return `${method === 'ANY' ? '' : `${method} `}${pattern}`;
}
