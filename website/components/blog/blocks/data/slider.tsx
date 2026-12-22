'use client';

import { useId, useState } from 'react';
import { resultAt, type SliderResult } from '../../../../lib/blog/words/slider.ts';
import styles from './slider.module.css';

export interface SliderProps {
  label: string;
  min: number;
  max: number;
  step?: number;
  start: number;
  results: SliderResult[];
}

/** One number to move, and what follows from it. The page is served with the first answer. */
export function Slider({ label, start, results, ...range }: SliderProps) {
  const id = useId();
  const [value, setValue] = useState(start);
  return (
    <div className={styles.slider} data-block="slider">
      <label htmlFor={id}>
        {label} <strong>{value.toLocaleString('en')}</strong>
      </label>
      <input
        id={id}
        type="range"
        {...range}
        value={value}
        onChange={(event) => setValue(event.target.valueAsNumber)}
      />
      <output htmlFor={id} className={styles.results}>
        {results.map((result) => (
          <span key={result.name}>
            {result.name} <strong>{resultAt(result, value)}</strong>
          </span>
        ))}
      </output>
    </div>
  );
}
