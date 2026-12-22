'use client';

import { useState } from 'react';
import type { Answer, Input } from '../../lib/check/types.ts';
import { chartClass, Query } from '../ui/query/query.tsx';
import styles from './check.module.css';
import { Examples, Settings } from './input/controls.tsx';
import { ValueField } from './input/value-field.tsx';
import { useAnswer } from './use-answer.ts';
import { Verdict } from './verdict.tsx';

export function LiveCheck({ start, still }: { start: Input; still: Answer }) {
  const [input, setInput] = useState(start);
  const { result, failed, load } = useAnswer(still, input.value, input);

  function change(next: Partial<Input>) {
    load();
    setInput((current) => ({ ...current, ...next }));
  }

  return (
    <>
      <ValueField value={input.value} onReach={load} onType={(value) => change({ value })} />
      <div className={styles.stage}>
        <section className={`${chartClass} ${styles.chart}`} aria-label="The query">
          <Query lines={result.lines} />
        </section>
        <Verdict result={result} failed={failed} />
      </div>
      <div className={styles.below}>
        <Examples current={input} onTake={change} />
        <Settings current={input} onChange={change} />
      </div>
    </>
  );
}
