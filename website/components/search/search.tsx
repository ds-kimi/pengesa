'use client';

import { lazy, Suspense, useEffect, useState } from 'react';
import styles from './search.module.css';

const load = () => import('./dialog.tsx');
const Dialog = lazy(load);

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.matches('input, textarea, select');
}

/** `/` or Ctrl+K, as in most documentations. */
function useShortcut(act: () => void): void {
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      const slash = event.key === '/' && !isTyping(event.target);
      const command = event.key === 'k' && (event.metaKey || event.ctrlKey);
      if (!slash && !command) return;
      event.preventDefault();
      act();
    };
    addEventListener('keydown', listen);
    return () => removeEventListener('keydown', listen);
  });
}

/** Only this button is on every page. The window and the texts arrive when it is used. */
export function Search() {
  const [open, setOpen] = useState(false);

  useShortcut(() => setOpen(true));

  return (
    <>
      <button
        type="button"
        className={styles.opener}
        data-script
        aria-haspopup="dialog"
        aria-keyshortcuts="/ Meta+K Control+K"
        onPointerEnter={load}
        onClick={() => setOpen(true)}
      >
        <svg className={styles.lens} viewBox="0 0 20 20" aria-hidden="true">
          <path d="M6 2h6v2h2v2h2v6h-2v2h-2v2H6v-2H4v-2H2V6h2V4h2zM14 14h2v2h2v3h-2v-2h-2z" />
          <path className={styles.hole} d="M7 5h4v2h2v4h-2v2H7v-2H5V7h2z" />
        </svg>
        <span>Search</span>
      </button>
      {open ? (
        <Suspense>
          <Dialog onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
