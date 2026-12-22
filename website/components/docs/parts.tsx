import type { ComponentProps, ReactElement } from 'react';
import { copied, highlight } from '../../lib/markdown/highlight.ts';
import { CodeBlock } from '../ui/code/code-block.tsx';
import { Table } from '../ui/table/table.tsx';
import styles from './prose.module.css';

type CodeProps = { children?: string; className?: string; 'data-name'?: string };

/** `<pre><code>`, as Markdown gives it, in the block of the design. */
export function Pre({ children }: { children?: ReactElement<CodeProps> }) {
  const { children: text = '', className, 'data-name': name = 'Text' } = children?.props ?? {};
  const code = text.trimEnd();
  const lang = className?.replace('language-', '');
  const keyed = highlight(code, lang).map((piece, at) => ({
    ...piece,
    key: at,
  }));
  return (
    <CodeBlock name={name} text={copied(code, lang)}>
      {keyed.map(({ key, role, text: piece }) =>
        role ? (
          <span key={key} className={`tok-${role}`}>
            {piece}
          </span>
        ) : (
          piece
        ),
      )}
    </CodeBlock>
  );
}

export function DocTable({ 'aria-label': label, children }: ComponentProps<'table'>) {
  return <Table label={label ?? 'Table'}>{children}</Table>;
}

function Anchor({ id }: { id: string | undefined }) {
  return (
    <a className={styles.anchor} href={`#${id}`}>
      <span aria-hidden="true">#</span>
      <span className="visually-hidden">Link to this section</span>
    </a>
  );
}

export function H2({ id, children }: ComponentProps<'h2'>) {
  return (
    <h2 id={id}>
      {children} <Anchor id={id} />
    </h2>
  );
}

export function H3({ id, children }: ComponentProps<'h3'>) {
  return (
    <h3 id={id}>
      {children} <Anchor id={id} />
    </h3>
  );
}
