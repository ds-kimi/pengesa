import { type Example, examples } from '../../../lib/check/examples.ts';
import { toHash } from '../../../lib/check/share.ts';
import type { Dialect, Input, Setting, Way } from '../../../lib/check/types.ts';
import { Button } from '../../ui/button/button.tsx';
import { CopyButton } from '../../ui/button/copy-button.tsx';
import { Choice } from '../../ui/field/choice.tsx';
import styles from '../check.module.css';

const WAYS: Record<Way, string> = {
  pasted: 'Between quotes, as it is',
  doubled: 'Between quotes, its quotes doubled',
  number: 'As a number, without quotes',
  parameter: 'As a parameter',
};

const DIALECTS: Record<Dialect, string> = {
  postgres: 'Postgres',
  mysql: 'MySQL',
  sqlite: 'SQLite',
};

function isCurrent(example: Example, { value, way, dialect }: Input): boolean {
  return example.value === value && example.way === way && example.dialect === dialect;
}

function Group(props: { attack: boolean; current: Input; onTake: (input: Input) => void }) {
  const own = examples.filter((example) => example.attack === props.attack);
  return (
    <fieldset className={styles.examples}>
      <legend>{props.attack ? 'Try an attack' : 'Try an ordinary value'}</legend>
      {own.map((example) => (
        <Button
          key={example.name}
          aria-pressed={isCurrent(example, props.current)}
          onClick={() =>
            props.onTake({ value: example.value, way: example.way, dialect: example.dialect })
          }
        >
          {example.name}
        </Button>
      ))}
    </fieldset>
  );
}

export function Examples(props: { current: Input; onTake: (input: Input) => void }) {
  return (
    <div className={styles.groups}>
      <Group {...props} attack />
      <Group {...props} attack={false} />
    </div>
  );
}

interface SettingsProps {
  current: Input;
  onChange: (setting: Partial<Setting>) => void;
  shares: boolean;
}

export function Settings(props: SettingsProps) {
  const { way, dialect } = props.current;
  return (
    <div className={styles.settings}>
      <Choice
        label="How the app writes the value"
        value={way}
        options={WAYS}
        onChoose={(way) => props.onChange({ way })}
      />
      <Choice
        label="Database"
        value={dialect}
        options={DIALECTS}
        onChoose={(dialect) => props.onChange({ dialect })}
      />
      {props.shares ? (
        <CopyButton
          what="to this value"
          text={() => location.origin + location.pathname + toHash(props.current)}
        >
          Copy the link
        </CopyButton>
      ) : null}
    </div>
  );
}
