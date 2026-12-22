import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './button.module.css';

type Look = 'main' | 'quiet';

function classes(look: Look): string {
  return `stepped ${styles.button} ${styles[look]}`;
}

export function ButtonLink(props: { href: string; look?: Look; children: ReactNode }) {
  return (
    <a className={classes(props.look ?? 'quiet')} href={props.href}>
      {props.children}
    </a>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: Look;
  /** What the button says while it works. It stays focusable and ignores clicks. */
  busy?: string | undefined;
  /** It does nothing without a script, and is not shown then. */
  'data-script'?: boolean;
}

export function Button({ look = 'quiet', busy, children, onClick, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={classes(look)}
      aria-disabled={busy ? true : undefined}
      onClick={busy ? undefined : onClick}
    >
      <span className={busy ? styles.hidden : undefined}>{children}</span>
      {busy ? <span className={styles.busy}>{busy}</span> : null}
    </button>
  );
}
