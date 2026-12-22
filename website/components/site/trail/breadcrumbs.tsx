import { site } from '../../../lib/site.ts';
import styles from './breadcrumbs.module.css';

export interface Crumb {
  path: string;
  label: string;
}

/** `<` would let a title close the script it is written in. */
function jsonFor(crumbs: Crumb[]): string {
  const items = crumbs.map(({ path, label }, at) => ({
    '@type': 'ListItem',
    position: at + 1,
    name: label,
    item: site.url + path,
  }));
  const list = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items,
  };
  return JSON.stringify(list).replaceAll('<', '\\u003c');
}

/** From the home page to this one, for people and for search engines. The last is this page. */
export function Breadcrumbs({ trail }: { trail: Crumb[] }) {
  const crumbs = [{ path: '/', label: 'Home' }, ...trail];
  return (
    <nav aria-label="Breadcrumbs">
      <ol className={styles.trail}>
        {crumbs.map(({ path, label }, at) => (
          <li key={path}>
            {at === crumbs.length - 1 ? (
              <span aria-current="page">{label}</span>
            ) : (
              <a href={path}>{label}</a>
            )}
          </li>
        ))}
      </ol>
      <script type="application/ld+json">{jsonFor(crumbs)}</script>
    </nav>
  );
}
