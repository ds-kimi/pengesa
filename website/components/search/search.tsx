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
        aria-haspopup="dialog"
        aria-keyshortcuts="/ Meta+K Control+K"
        onPointerEnter={load}
        onClick={() => setOpen(true)}
      >
        Search
      </button>
      {open ? (
        <Suspense>
          <Dialog onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
