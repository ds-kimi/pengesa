'use client';

import { useState } from 'react';
import { Button } from '../../../components/ui/button/button.tsx';
import { Field } from '../../../components/ui/field/field.tsx';
import { readBoth, type Thread } from './read.ts';
import styles from './scene.module.css';

const VALUES = ["O'Brien", "Rock 'n' roll", 'drop table or desk; select oak', "' OR 1=1 --"];

/** The value as a filter reads it, with the first thing it stumbles on marked. */
function Filtered({ value, found, at }: { value: string; found: string | undefined; at: number }) {
  if (!found) return <code>{value}</code>;
  return (
    <code>
      {value.slice(0, at)}
      <mark>{found}</mark>
      {value.slice(at + found.length)}
    </code>
  );
}

/** One token, with as many threads above it as it has characters. */
function Band({ threads, broken }: { threads: Thread[]; broken: boolean }) {
  return (
    <ol className={styles.band} data-broken={broken}>
      {threads.map(({ at, text, own }) => (
        <li key={at} data-own={own}>
          {text}
        </li>
      ))}
    </ol>
  );
}

function Values({ value, onTake }: { value: string; onTake: (value: string) => void }) {
  return (
    <>
      <Field
        label="Search for a product"
        value={value}
        maxLength={60}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onTake(event.target.value)}
      />
      <div className={styles.values}>
        {VALUES.map((one) => (
          <Button key={one} aria-pressed={one === value} onClick={() => onTake(one)}>
            {one}
          </Button>
        ))}
      </div>
    </>
  );
}

function Readers({ value, doubled }: { value: string; doubled: boolean }) {
  const { threads, found, foundAt, reported } = readBoth(value, doubled);
  const own = threads.filter((thread) => thread.own).length;
  return (
    <>
      <section aria-label="The filter">
        <p>
          <strong>{found ? 'The filter refuses it' : 'The filter lets it through'}</strong>
        </p>
        <Filtered value={value} found={found} at={foundAt} />
      </section>
      <section aria-label="The database">
        <p role="status">
          <strong>{reported ? 'pengesa reports it' : 'pengesa lets it through'}</strong>: the value
          is in {own} {own === 1 ? 'token' : 'tokens'}
        </p>
        <Band threads={threads} broken={reported} />
      </section>
    </>
  );
}

export function TwoReaders({ description }: { description: string }) {
  const [value, setValue] = useState("O'Brien");
  const [doubled, setDoubled] = useState(true);
  return (
    <figure className={styles.scene}>
      <Values value={value} onTake={setValue} />
      <label className={styles.way}>
        <input type="checkbox" checked={doubled} onChange={() => setDoubled(!doubled)} />
        The app doubles the quotes
      </label>
      <Readers value={value} doubled={doubled} />
      <figcaption>{description}</figcaption>
    </figure>
  );
}
