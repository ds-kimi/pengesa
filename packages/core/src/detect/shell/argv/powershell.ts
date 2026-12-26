const POWERSHELL = /(?:^|[\\/])powershell(?:\.exe)?$/i;
// Its options, in any of their short forms. What is not one of them begins the
// line, also with a sign in front: `/srv/a; calc`.
const TAKES_WORD = /^[-/](?:ex\w*|ep|v\w*|w\w*|o\w*|i|if|in\w*|ps\w*|con\w*)$/i;
const ALONE = /^[-/](?:no\w*|sta|mta)$/i;
const COMMAND = /^[-/]c(?:o(?:m\w*)?)?$/i;
/** `-File` and `-EncodedCommand`: no line follows. */
const NO_LINE = /^[-/](?:f\w*|e|ec|en\w*)$/i;

/**
 * Where the line of Windows PowerShell begins, that needs no `-Command`: it
 * runs what follows its options, `powershell -NoProfile "Get-Item x"`.
 * PowerShell 7 takes that for the name of a file.
 */
export function powershellLine(words: readonly string[]): number | undefined {
  if (!POWERSHELL.test(words[0] ?? '')) return undefined;
  let at = 1;
  for (; TAKES_WORD.test(words[at] ?? '') || ALONE.test(words[at] ?? ''); at++)
    if (TAKES_WORD.test(words[at] as string)) at++;
  if (NO_LINE.test(words[at] ?? '')) return undefined;
  if (COMMAND.test(words[at] ?? '')) at++;
  return at < words.length ? at : undefined;
}
