'use client';

import { type ReactNode, useEffect, useId, useRef } from 'react';
import styles from './docs.module.css';

/** A list beside the text. Where there is no room, a button opens it as a popover. */
export function Panel(props: { name: string; className: string | undefined; children: ReactNode }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);

  // The list has its own scroll: without this, a page of its end is not seen in it.
  useEffect(() => {
    const here = panel.current?.querySelector<HTMLElement>('[aria-current]');
    if (here) panel.current?.scrollTo({ top: here.offsetTop - innerHeight / 2 });
  }, []);

  // A link to a place of the same page would leave the popover open, over what was asked for.
  useEffect(() => {
    const close = () => {
      if (panel.current?.matches(':popover-open')) panel.current.hidePopover();
    };
    addEventListener('hashchange', close);
    return () => removeEventListener('hashchange', close);
  }, []);

  return (
    <div className={props.className}>
      <button type="button" className={styles.opener} popoverTarget={id}>
        {props.name}
      </button>
      <nav ref={panel} id={id} popover="auto" aria-label={props.name} className={styles.panel}>
        {props.children}
      </nav>
    </div>
  );
}
