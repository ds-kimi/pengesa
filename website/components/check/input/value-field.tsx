import { Field } from '../../ui/field/field.tsx';
import styles from '../check.module.css';

/** Longer values say nothing more, and no longer fit the chart. */
const LONGEST = 120;

interface ValueFieldProps {
  value: string;
  onReach: () => void;
  onType: (value: string) => void;
}

export function ValueField({ value, onReach, onType }: ValueFieldProps) {
  return (
    <div className={styles.value}>
      <Field
        label="Search for a product"
        hint="Checked in your browser. Nothing you type is sent."
        value={value}
        maxLength={LONGEST}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onFocus={onReach}
        onPointerEnter={onReach}
        onChange={(event) => onType(event.target.value)}
      />
    </div>
  );
}
