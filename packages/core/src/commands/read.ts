import { type ShellToken, tokenizeShell } from '../detect/shell/index.ts';
import { add, type Commands, endCommand, endWord, escaped, redirect, type Word } from './words.ts';

// `$name` and `${name}` are text of the app. Any other expansion can hold a
// command, or is read in one way by `sh` and in another by `bash`.
const VARIABLE = /^\$(?:\w+|[@*#?$!-]|\{\w+\})$/;

/** Takes one piece of syntax in. False when the line cannot be followed past it. */
function syntax(state: Commands, token: string): boolean {
  if (token === '"' || token === "'") {
    state.quote = state.quote ? undefined : token;
    add(state, '');
    return true;
  }
  if (token[0] === '\\') {
    escaped(state, token);
    return token.length > 1;
  }
  if (token[0] === '$') {
    add(state, token, false);
    return VARIABLE.test(token);
  }
  if (token === '<' || token === '>') return redirect(state, token);
  if ('&|'.includes(token) && state.redirecting) return true;
  if (';&|\n'.includes(token)) return endCommand(state);
  add(state, token, false);
  return !'()`'.includes(token);
}

function take(state: Commands, line: string, token: ShellToken): boolean {
  const text = line.slice(token.start, token.end);
  state.at = token.start;
  if (token.kind === 'syntax') {
    const before = state.redirecting;
    const read = syntax(state, text);
    if (state.redirecting === before) state.redirecting = '';
    return read;
  }
  state.redirecting = '';
  if (token.kind === 'space') endWord(state);
  else if (token.kind !== 'comment') add(state, text);
  return true;
}

/**
 * The commands of a line for a POSIX shell, each as its words. Undefined when
 * it holds something that can start a program out of sight: a substitution, a
 * subshell, a here-document, an expansion with an operator, an open quote.
 */
export function commandsIn(line: string): Word[][] | undefined {
  // The tokenizer takes a carriage return for a space, and the shell does not.
  if (line.includes('\r')) return undefined;
  const state: Commands = {
    done: [],
    words: [],
    word: undefined,
    quote: undefined,
    at: 0,
    target: false,
    redirecting: '',
  };
  const tokens = tokenizeShell(line);
  for (const [i, token] of tokens.entries()) {
    // The sign of a comment, which is no word.
    if (tokens[i + 1]?.kind === 'comment') continue;
    if (!take(state, line, token)) return undefined;
  }
  return endCommand(state) && !state.quote ? state.done : undefined;
}
