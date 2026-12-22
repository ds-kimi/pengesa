import type { Edit } from './edits.ts';
import { BLOCK } from './text.ts';

const indent = (text: string) => text.replace(/^(?=.)/gm, '    ');

function what({ before, after }: Edit): string {
  if (after === undefined) return 'deleted: it holds nothing else';
  return before === undefined ? 'created' : 'the rest of the file stays as it is';
}

/** The files the block goes into or out of, with its text when it is added. */
export function editsText(edits: readonly Edit[], adding: boolean): string {
  const files = edits.map((edit) => `    ${edit.file.padEnd(17)} ${what(edit)}\n`).join('');
  return adding
    ? `  Instructions for coding agents, read on every task:\n\n${indent(BLOCK)}\n\n${files}`
    : `  The pengesa block in the instructions for coding agents:\n${files}`;
}
