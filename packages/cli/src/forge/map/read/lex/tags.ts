/**
 * The tokenizer reads JavaScript, where `</b>` would start a regular
 * expression that swallows the braces after it. A tag never needs its slash
 * here, so it is blanked, at the same length to keep every offset.
 */
export function withoutTagSlashes(text: string): string {
  return text.replaceAll('</', '< ').replace(/(?<![*/])\/>/g, ' >');
}

/** Text between two tags with its quotes blanked: a lone `'` or backtick there opens a string for nobody. */
export function withoutTagQuotes(text: string): string {
  // No `=` and no `;`: code between a comparison and a block has one or the other.
  return text.replace(/(?:(?<=[\w"'}\s]>)[^<>{}=;]+(?=[<{])|(?<=\})[^<>{}=;]+(?=<))/g, (run) =>
    run.replace(/['"`]|\/[*/]/g, (mark) => ' '.repeat(mark.length)),
  );
}
