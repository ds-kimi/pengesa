import { footerPages, type NavigationItem, projectPages } from '../../lib/navigation.ts';
import { site } from '../../lib/site.ts';
import { Logo } from './logo.tsx';
import styles from './site.module.css';

function Links({ label, items }: { label: string; items: NavigationItem[] }) {
  return (
    <nav aria-label={label}>
      <ul>
        {items.map((item) => (
          <li key={item.href}>
            <a href={item.href}>{item.label}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.about}>
        <a href="/" className={styles.home}>
          <Logo />
        </a>
        <p>
          By <a href={site.author.url}>{site.author.name}</a> and{' '}
          <a href="/contributors">contributors</a>. The code is under Apache-2.0, the logo and the
          articles under CC BY 4.0.
        </p>
        <small>
          This site sets no cookie, counts no visit and loads nothing from another address.
        </small>
      </div>
      <Links label="Site" items={footerPages} />
      <Links label="Project" items={projectPages} />
    </footer>
  );
}
