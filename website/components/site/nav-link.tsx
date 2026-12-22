'use client';

import { usePathname } from 'next/navigation';
import type { NavigationItem } from '../../lib/navigation.ts';

/** A plain link: pages are files, and the browser loads them well by itself. */
export function NavLink({ href, label }: NavigationItem) {
  const path = usePathname();
  const here = path === href ? 'page' : path.startsWith(`${href}/`) ? 'true' : undefined;
  return (
    <a href={href} aria-current={here}>
      {label}
    </a>
  );
}
