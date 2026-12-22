import { type ReactNode, useId } from 'react';
import { partsOf } from '../parts.ts';
import styles from './choose.module.css';

interface TabsProps {
  /** What one chooses between: "The same check in three languages". */
  about: string;
  children: ReactNode;
}

/** Radio buttons drawn as tabs: they work with the arrow keys, and without a script. */
export function Tabs({ about, children }: TabsProps) {
  const name = useId();
  return (
    <fieldset className={styles.tabs} data-block="tabs">
      <legend>{about}</legend>
      <div className={styles.row}>
        {partsOf(children).flatMap((tab, at) => [
          <label key={tab.key} className={styles.head}>
            <input type="radio" name={name} defaultChecked={at === 0} />
            <span>{tab.title}</span>
          </label>,
          <div key={`${tab.key}-panel`} className={styles.panel}>
            {tab.children}
          </div>,
        ])}
      </div>
    </fieldset>
  );
}

/** The same thing twice, in one place: what changed is what the eye sees move. */
export function Change({ about, children }: TabsProps) {
  const name = useId();
  const sides = partsOf(children);
  return (
    <fieldset className={styles.tabs} data-block="change">
      <legend>{about}</legend>
      <div
        className={styles.place}
        style={{ gridTemplateColumns: `repeat(${sides.length}, auto) minmax(0, 1fr)` }}
      >
        {sides.flatMap((side, at) => [
          <label key={side.key} className={styles.head}>
            <input type="radio" name={name} defaultChecked={at === sides.length - 1} />
            <span>{side.title}</span>
          </label>,
          <div key={`${side.key}-panel`} className={styles.panel}>
            {side.children}
          </div>,
        ])}
      </div>
    </fieldset>
  );
}
