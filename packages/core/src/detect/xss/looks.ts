// Request-layer signatures for cross-site scripting. They only flag: a
// forum post about HTML holds every one of them, and only the place the
// value is written to decides. Each pattern is linear-time and fuzzed by
// the ReDoS test.

const HANDLERS =
  '(?:error|load|click|dblclick|mouse(?:over|enter|down|up|move|out)|focus(?:in)?|blur|toggle|begin|start|end|animation(?:start|end|iteration)|transitionend|pointer(?:over|enter|down)|key(?:down|up|press)|submit|input|change|wheel|scroll|drag(?:start)?|drop|copy|paste|message|hashchange|popstate|pageshow|unhandledrejection)';

const SIGNATURES: ReadonlyArray<readonly [RegExp, string]> = [
  [/<\/?script[\s/>]/i, 'script tag'],
  [new RegExp(`<[a-z][^<>]{0,300}[\\s/"']on${HANDLERS}\\s*=`, 'i'), 'tag with an event handler'],
  [
    new RegExp(`["'][\\s/]*on${HANDLERS}\\s*=\\s*["'\`]?[a-z(\\[]`, 'i'),
    'event handler after a quote',
  ],
  [/<(?:iframe|object|embed|base|applet)[\s/>]/i, 'tag that loads another document'],
  [/(?:^|["'\s=(,])j\s?a\s?v\s?a\s?s\s?c\s?r\s?i\s?p\s?t:[^\s]/i, 'javascript: URL'],
  [/\bdata:text\/html[;,]/i, 'data: URL holding HTML'],
  [/\bsrcdoc\s*=/i, 'srcdoc attribute'],
  [
    /<svg[\s/>][^<>]{0,300}(?:>\s{0,300})?<(?:script|animate|set|foreignobject)\b/i,
    'SVG holding active content',
  ],
];

/**
 * Says whether a string looks like a cross-site scripting attempt, and why.
 * Request layer: a match flags the request, it never blocks it.
 */
export function looksLikeXss(value: string): string | undefined {
  if (value.length < 6) return undefined;
  for (const [pattern, reason] of SIGNATURES) {
    if (pattern.test(value)) return reason;
  }
  return undefined;
}
