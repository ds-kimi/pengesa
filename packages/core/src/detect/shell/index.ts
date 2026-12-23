export { isShell } from './argv/line.ts';
export { detectArgumentInjection, shellLineOf, shellStartOf } from './argv/option.ts';
export { detectShellInjection } from './inject.ts';
export { looksLikeShellInjection } from './looks.ts';
export type { ShellToken, ShellTokenKind } from './reader.ts';
export { tokenizeShell } from './tokenize.ts';
