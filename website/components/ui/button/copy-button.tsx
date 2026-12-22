'use client';

import { useState } from 'react';
import { Button } from './button.tsx';

const WORDS = { idle: 'Copy', done: 'Copied', failed: 'Select it to copy' } as const;

/** The answer replaces the word for two seconds, and is read out. */
export function CopyButton({ text, what }: { text: string; what: string }) {
  const [state, setState] = useState<keyof typeof WORDS>('idle');

  async function copy() {
    const next = await navigator.clipboard.writeText(text).then(
      () => 'done' as const,
      () => 'failed' as const,
    );
    setState(next);
    setTimeout(() => setState('idle'), 2000);
  }

  return (
    <Button onClick={copy}>
      <span aria-live="polite">{WORDS[state]}</span>
      <span className="visually-hidden"> {what}</span>
    </Button>
  );
}
