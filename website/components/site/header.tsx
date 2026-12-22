import { headerPages } from '../../lib/navigation.ts';
import { site } from '../../lib/site.ts';
import { Search } from '../search/search.tsx';
import { ButtonLink } from '../ui/button/button.tsx';
import styles from './header.module.css';
import { Logo } from './logo.tsx';
import { NavLink } from './nav-link.tsx';

const MENU = 'site-menu';

/** On a phone the list is a popover: the browser opens it, closes it and handles Escape. */
export function Header() {
  return (
    <header className={styles.header}>
      <a className="skip" href="#content">
        Skip to the content
      </a>
      <a className={styles.home} href="/">
        <Logo />
      </a>
      <nav aria-label="Main" id={MENU} popover="auto" className={styles.pages}>
        <ul>
          {headerPages.map((page) => (
            <li key={page.href}>
              <NavLink {...page} />
            </li>
          ))}
        </ul>
      </nav>
      <Search />
      <ButtonLink href={site.repository}>GitHub</ButtonLink>
      <button className={styles.menu} type="button" popoverTarget={MENU}>
        Menu
      </button>
    </header>
  );
}
