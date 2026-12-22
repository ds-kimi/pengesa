const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  tab: '\t',
  newline: '\n',
  colon: ':',
  semi: ';',
  comma: ',',
  period: '.',
  sol: '/',
  bsol: '\\',
  lpar: '(',
  rpar: ')',
  lsqb: '[',
  rsqb: ']',
  lbrack: '[',
  rbrack: ']',
  lcub: '{',
  rcub: '}',
  lbrace: '{',
  rbrace: '}',
  equals: '=',
  excl: '!',
  quest: '?',
  num: '#',
  percnt: '%',
  plus: '+',
  grave: '`',
  vert: '|',
  ast: '*',
  dollar: '$',
};

/**
 * Decodes HTML character references: decimal, hexadecimal (with or without
 * the final `;`, and any number of leading zeros, as browsers accept) and a set of named ones that matter for
 * payloads.
 */
export function htmlEntityDecode(input: string): string {
  if (!input.includes('&')) return input;
  return input.replace(
    /&(?:#0*(\d{1,7})|#[xX]0*([0-9a-fA-F]{1,6})|([a-zA-Z]{2,8}));?/g,
    (m, dec?: string, hex?: string, name?: string) => {
      if (dec !== undefined || hex !== undefined) {
        const cp =
          dec !== undefined ? Number.parseInt(dec, 10) : Number.parseInt(hex as string, 16);
        if (cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff))
          return String.fromCodePoint(cp);
        return m;
      }
      const named = NAMED_ENTITIES[(name as string).toLowerCase()];
      return named ?? m;
    },
  );
}
