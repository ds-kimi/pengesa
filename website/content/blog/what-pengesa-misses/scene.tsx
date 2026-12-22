'use client';

import { useState } from 'react';
import { Verdict } from '../../../components/check/verdict.tsx';
import { Choice } from '../../../components/ui/field/choice.tsx';
import { Field } from '../../../components/ui/field/field.tsx';
import { chartClass, Query } from '../../../components/ui/query/query.tsx';
import { answer } from '../../../lib/check/answer.ts';
import { type Change, type ChangeName, changes } from './changes.ts';
import styles from './scene.module.css';

const names = Object.fromEntries(
  Object.entries(changes).map(([name, { does }]) => [name, does]),
) as Record<ChangeName, string>;

/** The detector of the package, told what the request held and given what the app wrote. */
function ask({ write, way, before }: Change, value: string) {
  return answer(write(value), { way, dialect: 'postgres' }, before ? '' : value);
}

export function GetPast({ description }: { description: string }) {
  const [name, setName] = useState<ChangeName>('cut');
  const [value, setValue] = useState<string>(changes.cut.sends);
  const result = ask(changes[name], value);
  const choose = (next: ChangeName) => {
    setName(next);
    setValue(changes[next].sends);
  };
  return (
    <figure className={styles.scene}>
      <div className={styles.controls}>
        <Choice label="The app does this first" value={name} options={names} onChoose={choose} />
        <Field
          label="The highest price, as sent"
          value={value}
          maxLength={80}
          onChange={(event) => setValue(event.target.value)}
        />
      </div>
      <section className={`${chartClass} ${styles.chart}`} aria-label="The query">
        <Query lines={result.lines} />
      </section>
      <Verdict result={result} failed={false} />
      <figcaption>{description}</figcaption>
    </figure>
  );
}
