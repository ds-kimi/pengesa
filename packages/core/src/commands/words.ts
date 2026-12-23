/** One word of a command. `plain` is false when an expansion or a glob decides what it is. */
export interface Word {
  text: string;
  plain: boolean;
  /** Where it starts in the line. */
  start: number;
}

/** Reads the words of a line, one command after the other. */
export interface Commands {
  done: Word[][];
  words: Word[];
  word: Word | undefined;
  /** Inside which quote the reader stands. */
  quote: string | undefined;
  /** Where the token being read starts. */
  at: number;
  /** The next word is the file of a redirection. */
  target: boolean;
  /** The `<` and `>` just read: a `&` or a `|` right after belongs to them. */
  redirecting: string;
}

/** Adds to the word being read. */
export function add(state: Commands, text: string, plain = true): void {
  state.word ??= { text: '', plain: true, start: state.at };
  state.word.text += text;
  state.word.plain &&= plain;
}

/** Ends the word being read, if any. */
export function endWord(state: Commands): void {
  const { word } = state;
  if (!word) return;
  if (!state.target) state.words.push(word);
  // `bash` ends a redirection at `>&-`: in `>&-id`, `id` is the program.
  else if (/^-./s.test(word.text)) state.words.push({ ...word, plain: false });
  state.target = false;
  state.word = undefined;
}

/** Ends the command being read. False when a redirection in it has no file. */
export function endCommand(state: Commands): boolean {
  endWord(state);
  if (state.words.length) state.done.push(state.words);
  state.words = [];
  return !state.target;
}

/**
 * A `<` or a `>`: the word after it is a file. False for a here-document,
 * whose text is not read. A number right in front of it is a descriptor.
 */
export function redirect(state: Commands, sign: string): boolean {
  if (sign === '<' && state.redirecting.endsWith('<')) return false;
  const { word, at } = state;
  // `<->` and `<1-9>` are patterns of `zsh`: in `<->&id`, `id` is a program.
  if (state.target && /^\d*-\d*$/.test(word?.text ?? '')) return false;
  // `2>`, and not `"2">`, which is a word: its text is all there is of it.
  if (word && /^\d+$/.test(word.text) && at - word.start === word.text.length)
    state.word = undefined;
  endWord(state);
  if (state.target && !state.redirecting) return false;
  state.target = true;
  state.redirecting += sign;
  return true;
}

/** A backslash and what follows it, as the shell reads the pair. */
export function escaped(state: Commands, token: string): void {
  const next = token.slice(1);
  if (next === '\n') return;
  add(state, state.quote === '"' && !'$`"\\'.includes(next) ? token : next);
}
