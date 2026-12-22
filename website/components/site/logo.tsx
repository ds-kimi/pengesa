import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import styles from './site.module.css';

const INK = '#141414';

/** The lockup of `brand/`, whose name takes the colour of the text around it. */
export async function Logo() {
  const svg = await readFile(join(process.cwd(), '..', 'brand', 'lockup-on-light.svg'), 'utf8');
  const paths = [...svg.matchAll(/<path ([^>]*)\/>/g)].map(([, attributes = '']) => {
    const read = (name: string) => attributes.match(new RegExp(`${name}="([^"]*)"`))?.[1];
    const fill = read('fill');
    return {
      d: read('d'),
      transform: read('transform'),
      fill: fill === INK ? 'currentColor' : fill,
    };
  });
  return (
    <svg className={styles.logo} viewBox="0 0 392 84" role="img" aria-label="pengesa, home page">
      {paths.map((path) => (
        <path key={path.d} fillRule="evenodd" {...path} />
      ))}
    </svg>
  );
}
