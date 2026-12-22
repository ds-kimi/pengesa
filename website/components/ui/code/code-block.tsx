import type { ReactNode } from 'react';
import { CopyButton } from '../button/copy-button.tsx';
import { Scroller } from '../scroller/scroller.tsx';
import styles from './code.module.css';

interface CodeBlockProps {
  /** The text that the copy button gives. */
  text: string;
  /** The file it belongs in, or what it is when it belongs in none. */
  name: string;
  /** The same text with its colours. */
  children?: ReactNode;
}

export function CodeBlock({ text, name, children }: CodeBlockProps) {
  return (
    <figure className={styles.block} data-block="code">
      <figcaption className={styles.name}>
        <span>{name}</span>
        <CopyButton text={text} what={name} />
      </figcaption>
      <Scroller label={name}>
        <pre className={styles.code}>
          <code>{children ?? text}</code>
        </pre>
      </Scroller>
    </figure>
  );
}
