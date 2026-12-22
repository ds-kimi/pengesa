export const START = '<!-- pengesa:start -->';
export const END = '<!-- pengesa:end -->';

/** What a coding agent reads on every task. Kept short: it is paid for on every task. */
export const BLOCK: string = `${START}
## Security rules of this app (pengesa)

Before you add or change a route, a server action, a job or a query:

1. Read \`pengesa/RULES.md\`.
2. Use the \`pengesa-code\` skill. Most changes need no detector; it helps you decide.
3. Finish with \`npx pengesa forge check --changed\`. It must pass.

Never loosen or delete a detector, a case or a rule to get a check through: ask the user.
${END}`;

const FOUND = /^<!-- pengesa:start -->[^\S\n]*\n[\s\S]*?^<!-- pengesa:end -->/m;

/** Where the block is in `text`, or undefined. Throws when its marks do not pair up. */
function find(text: string, file: string): { from: number; to: number } | undefined {
  const marks = text.match(/^<!-- pengesa:(?:start|end) -->/gm) ?? [];
  if (!marks.length) return undefined;
  const match = FOUND.exec(text);
  if (marks.length !== 2 || !match)
    throw new Error(`${file}: expected one ${START} and one ${END} after it. Repair it by hand.`);
  return { from: match.index, to: match.index + match[0].length };
}

/** `text` with the block added at its end, or brought up to date where it is. */
export function withBlock(text: string, file: string): string {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const block = BLOCK.replaceAll('\n', eol);
  const at = find(text, file);
  if (at) return text.slice(0, at.from) + block + text.slice(at.to);
  if (!text) return `${block}\n`;
  // The end of the file stays as it was, so that `withoutBlock` can give it back.
  return text.endsWith('\n') ? `${text}${eol}${block}${eol}` : `${text}${eol}${eol}${block}`;
}

/** The exact text there was before `withBlock`. */
export function withoutBlock(text: string, file: string): string {
  const at = find(text, file);
  if (!at) return text;
  const before = text.slice(0, at.from);
  const after = text.slice(at.to);
  if (!after) return before.replace(/(?:\r?\n){1,2}$/, '');
  return before.replace(/\r?\n$/, '') + after.replace(/^\r?\n/, '');
}
