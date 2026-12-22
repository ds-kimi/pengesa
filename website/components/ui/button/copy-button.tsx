'use client';

import { useState } from 'react';
import { Button } from './button.tsx';

const ANSWERS = { done: 'Copied', failed: 'Select it to copy' } as const;

interface CopyButtonProps {
  /** A function when the text depends on the moment, or has to be fetched. */
  text: string | (() => string | Promise<string>);
  /** What is copied, for somebody who hears the button without seeing what is beside it. */
  what: string;
  children?: string;
}

/** Safari only lets a page copy during the click: the text is promised there, and comes later. */
function write(text: CopyButtonProps['text']): Promise<void> {
  if (typeof text === 'string') return navigator.clipboard.writeText(text);
  const blob = Promise.resolve(text()).then((value) => new Blob([value], { type: 'text/plain' }));
  return navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
}

/** The answer replaces the word for two seconds, and is read out. */
export function CopyButton({ text, what, children = 'Copy' }: CopyButtonProps) {
  const [state, setState] = useState<keyof typeof ANSWERS>();

  async function copy() {
    const next = await write(text).then(
      () => 'done' as const,
      () => 'failed' as const,
    );
    setState(next);
    setTimeout(() => setState(undefined), 2000);
  }

  return (
    <Button onClick={copy} data-script>
      <span aria-live="polite">{state ? ANSWERS[state] : children}</span>
      <span className="visually-hidden"> {what}</span>
    </Button>
  );
}
