'use client';

import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Field } from '../ui/field/field.tsx';
import { Results } from './results.tsx';
import styles from './search.module.css';
import { useHits } from './use-hits.ts';

/** The arrows go through the field and the results, as in the search of an editor. */
function move(event: KeyboardEvent<HTMLElement>): void {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('input, li > a')];
  const at = stops.indexOf(document.activeElement as HTMLElement);
  stops[Math.max(0, Math.min(at + step, stops.length - 1))]?.focus();
}

function sentence(state: string, question: string, count: number): string {
  if (state === 'failed') return 'The search could not be loaded. Close it and try again.';
  if (state === 'loading') return 'Loading the texts…';
  if (!question.trim()) return 'Try a rule id, a framework, or a question.';
  if (count === 0) return 'Nothing found. Try one word, or a rule id such as sqli.sink.';
  return count === 1 ? '1 result' : `The ${count} best results`;
}

/** Enter opens the best answer. */
function Ask({ question, onAsk }: { question: string; onAsk: (question: string) => void }) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        event.currentTarget.closest('dialog')?.querySelector<HTMLElement>('li > a')?.click();
      }}
    >
      <Field
        label="Search the documentation"
        type="search"
        autoComplete="off"
        enterKeyHint="go"
        value={question}
        onChange={(event) => onAsk(event.target.value)}
      />
      <button
        type="button"
        className={styles.close}
        onClick={(event) => event.currentTarget.closest('dialog')?.close()}
      >
        Close
      </button>
    </form>
  );
}

export default function Dialog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [question, setQuestion] = useState('');
  const { hits, state } = useHits(question);

  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-label="Search the documentation"
      closedby="any"
      onClose={onClose}
      onKeyDown={move}
    >
      <Ask question={question} onAsk={setQuestion} />
      <p role="status">{sentence(state, question, hits.length)}</p>
      <Results hits={hits} onPick={() => dialog.current?.close()} />
    </dialog>
  );
}
