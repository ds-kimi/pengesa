import { site } from '../../../lib/site.ts';
import styles from './breadcrumbs.module.css';
import { Structured } from './structured.tsx';

export interface Crumb {
  path: string;
  label: string;
}

function listOf(crumbs: Crumb[]) {
  const items = crumbs.map(({ path, label }, at) => ({
    '@type': 'ListItem',
    position: at + 1,
    name: label,
    item: site.url + path,
  }));
  return { '@type': 'BreadcrumbList', itemListElement: items };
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
      <Structured data={listOf(crumbs)} />
    </nav>
  );
}
