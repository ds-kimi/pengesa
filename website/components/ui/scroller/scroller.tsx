'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import styles from './scroller.module.css';

/**
 * A box that scrolls sideways, so that the page never does. Safari does not let the
 * keyboard reach such a box, so it becomes a tab stop, but only while something in it is
 * out of sight: a table that fits must not cost a key press.
 * A section with a name would be a landmark, and a page of code has thirty of one name.
 */
export function Scroller({ label, children }: { label: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const [scrolls, setScrolls] = useState(false);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => setScrolls(element.scrollWidth > element.clientWidth);
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);

  return (
    <figure
      ref={box}
      className={styles.scroller}
      aria-label={label}
      tabIndex={scrolls ? 0 : undefined}
    >
      {children}
    </figure>
  );
}
