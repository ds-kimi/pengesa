/**
 * Markup that is already safe to insert. Only `html` and `raw` make one. A
 * class, since data read from JSON can have a field `html` as well.
 */
class Markup {
  readonly html: string;
  constructor(text: string) {
    this.html = text;
  }
}
export type Html = Markup;

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ENTITIES[c] as string);
}

function part(value: unknown): string {
  if (value === undefined || value === null || value === false) return '';
  if (Array.isArray(value)) return value.map(part).join('');
  if (value instanceof Markup) return value.html;
  return escapeHtml(String(value));
}

/**
 * Template tag that escapes every interpolated value unless it is `Html`.
 * Event fields are attacker-controlled; building markup only through this
 * tag is what keeps a payload from becoming page content.
 */
export function html(strings: TemplateStringsArray, ...values: unknown[]): Html {
  let out = strings[0] ?? '';
  for (let i = 0; i < values.length; i++) out += part(values[i]) + (strings[i + 1] ?? '');
  return new Markup(out);
}

/** Trusted text inserted as is: the page's own CSS and script, never event data. */
export function raw(text: string): Html {
  return new Markup(text);
}
