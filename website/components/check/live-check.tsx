'use client';

import { useCallback, useState } from 'react';
import type { Answer, Input } from '../../lib/check/types.ts';
import { chartClass, Query } from '../ui/query/query.tsx';
import styles from './check.module.css';
import { Examples, Settings } from './input/controls.tsx';
import { ValueField } from './input/value-field.tsx';
import { useAnswer } from './use-answer.ts';
import { useShared } from './use-shared.ts';
import { Verdict } from './verdict.tsx';

interface LiveCheckProps {
  start: Input;
  still: Answer;
  /** Plays the first answer once, until the visitor does something. */
  plays?: boolean;
  /** The page can be opened on a value, and gives the address for it. */
  shares?: boolean;
}

function Stage(props: { result: Answer; failed: boolean; playing: boolean }) {
  return (
    <div className={`${styles.stage} ${props.playing ? styles.playing : ''}`}>
      <section className={`${chartClass} ${styles.chart}`} aria-label="The query">
        <Query lines={props.result.lines} />
      </section>
      <Verdict result={props.result} failed={props.failed} />
    </div>
  );
}

export function LiveCheck({ start, still, plays = false, shares = false }: LiveCheckProps) {
  const [input, setInput] = useState(start);
  const [playing, setPlaying] = useState(plays);
  const { result, failed, load } = useAnswer(still, input.value, input);

  const change = useCallback(
    (next: Partial<Input>) => {
      load();
      setPlaying(false);
      setInput((current) => ({ ...current, ...next }));
    },
    [load],
  );
  useShared(shares, change);

  return (
    <div className={styles.check}>
      <ValueField value={input.value} onReach={load} onType={(value) => change({ value })} />
      <Stage result={result} failed={failed} playing={playing} />
      <div className={styles.below}>
        <Examples current={input} onTake={change} />
        <Settings current={input} onChange={change} shares={shares} />
      </div>
    </div>
  );
}
