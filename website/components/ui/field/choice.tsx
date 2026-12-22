import { useId } from 'react';
import styles from './field.module.css';

interface ChoiceProps<Value extends string> {
  label: string;
  value: Value;
  options: Record<Value, string>;
  onChoose: (value: Value) => void;
}

/** A native list: it opens the way each phone and each keyboard expects. */
export function Choice<Value extends string>(props: ChoiceProps<Value>) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{props.label}</label>
      <span className={styles.list}>
        <select
          id={id}
          value={props.value}
          onChange={(event) => props.onChoose(event.target.value as Value)}
        >
          {Object.entries<string>(props.options).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </span>
    </div>
  );
}
