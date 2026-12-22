'use client';

import { useState } from 'react';
import { Button } from '../../../components/ui/button/button.tsx';
import holes from './holes.json';
import styles from './scene.module.css';

const SAYS: Record<string, string> = {
  stopped: 'Stopped',
  reported: 'Reported, not stopped',
  passes: 'Passes',
};
const all = holes.map(({ id }) => id);

interface RowProps {
  hole: (typeof holes)[number];
  on: boolean;
  onChange: () => void;
}

/** One attack, with its detector in place or taken out. */
function Row({ hole, on, onChange }: RowProps) {
  const result = on ? hole.result : 'passes';
  return (
    <li>
      <label>
        <input type="checkbox" checked={on} onChange={onChange} />
        <span>{hole.hole}</span>
      </label>
      <strong data-result={result}>{SAYS[result]}</strong>
    </li>
  );
}

export function TakeThemOut({ description }: { description: string }) {
  const [kept, setKept] = useState(all);
  const stopped = holes.filter(({ id, result }) => kept.includes(id) && result === 'stopped');
  const change = (id: string) =>
    setKept((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]));
  const some = kept.length > 0;
  return (
    <figure className={styles.scene}>
      <div className={styles.head}>
        <p role="status">
          <strong>{stopped.length}</strong> of {holes.length} attacks stopped
        </p>
        <Button onClick={() => setKept(some ? [] : all)}>
          {some ? 'Take every detector out' : 'Put them back'}
        </Button>
      </div>
      <ul className={styles.holes}>
        {holes.map((hole) => (
          <Row
            key={hole.id}
            hole={hole}
            on={kept.includes(hole.id)}
            onChange={() => change(hole.id)}
          />
        ))}
      </ul>
      <figcaption>{description}</figcaption>
    </figure>
  );
}
