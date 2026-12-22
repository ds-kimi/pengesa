'use client';

import { useState } from 'react';
import { Button } from './button.tsx';

const ANSWERS = { done: 'Copied', failed: 'Select it to copy' } as const;

interface CopyButtonProps {
  /** A function when the text depends on the moment, such as the address of the page. */
  text: string | (() => string);
  /** What is copied, for somebody who hears the button without seeing what is beside it. */
  what: string;
  children?: string;
}

/** The answer replaces the word for two seconds, and is read out. */
export function CopyButton({ text, what, children = 'Copy' }: CopyButtonProps) {
  const [state, setState] = useState<keyof typeof ANSWERS>();

  async function copy() {
    const next = await navigator.clipboard.writeText(typeof text === 'string' ? text : text()).then(
      () => 'done' as const,
      () => 'failed' as const,
    );
    setState(next);
    setTimeout(() => setState(undefined), 2000);
  }

  return (
    <Button onClick={copy}>
      <span aria-live="polite">{state ? ANSWERS[state] : children}</span>
      <span className="visually-hidden"> {what}</span>
    </Button>
  );
}
