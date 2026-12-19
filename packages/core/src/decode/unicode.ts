function fromHex(hex: string): string {
  return String.fromCharCode(Number.parseInt(hex, 16));
}

/**
 * Decodes `%uXXXX` (an old IIS form that some stacks still accept),
 * `\uXXXX`, `\u{X...}` and `\xXX` escapes, then applies NFKC so that
 * full-width and other compatibility forms fold to their ASCII equivalent.
 */
export function unicodeDecode(input: string): string {
  let value = input;
  if (value.includes('%u') || value.includes('%U') || value.includes('\\')) {
    value = value
      .replace(/%u([0-9a-fA-F]{4})/gi, (_, h: string) => fromHex(h))
      .replace(/\\u\{([0-9a-fA-F]{1,6})\}/g, (m, h: string) => {
        const cp = Number.parseInt(h, 16);
        return cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
      })
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) => fromHex(h))
      .replace(/\\x([0-9a-fA-F]{2})/g, (_, h: string) => fromHex(h));
  }
  return value.normalize('NFKC');
}

/** Removes NUL bytes, which some parsers drop and some patterns trip on. */
export function stripNul(input: string): string {
  return input.includes('\0') ? input.split('\0').join('') : input;
}
