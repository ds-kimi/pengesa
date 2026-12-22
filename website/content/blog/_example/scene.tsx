'use client';

import { useId, useState } from 'react';
import styles from './scene.module.css';

/** The page is served with the first query written out: it can be read before any script runs. */
export function TryIt({ description }: { description: string }) {
  const id = useId();
  const [name, setName] = useState("O'Brien");
  return (
    <figure className={styles.scene}>
      <label htmlFor={id}>A name</label>
      <input
        id={id}
        value={name}
        maxLength={40}
        onChange={(event) => setName(event.target.value)}
      />
      <output htmlFor={id}>
        <code>SELECT id FROM users WHERE name = '{name}'</code>
      </output>
      <figcaption>{description}</figcaption>
    </figure>
  );
}
