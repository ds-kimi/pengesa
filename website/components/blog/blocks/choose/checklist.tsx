import type { ReactNode } from 'react';
import { partsOf } from '../parts.ts';
import styles from './quiz.module.css';

/** Boxes to tick while one works. Nothing is kept: the page has no memory of who reads it. */
export function Checklist({ title, children }: { title: string; children: ReactNode }) {
  const tasks = partsOf(children);
  return (
    <section className={styles.checklist} data-block="checklist" aria-label={title}>
      <p className={styles.title}>{title}</p>
      <ul>
        {tasks.map((task) => (
          <li key={task.key}>
            <label>
              <input type="checkbox" />
              <span>{task.children}</span>
            </label>
          </li>
        ))}
      </ul>
      <p className={styles.count} aria-hidden="true">
        of {tasks.length} done
      </p>
    </section>
  );
}
