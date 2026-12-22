import type { ReactElement, ReactNode } from 'react';
import classes from '../../../components/blog/kits/covers/cover.module.css';
import { stepped } from '../../../components/blog/kits/covers/words.ts';
import { colourOf, coverStyles } from './colours.ts';

type Props = Record<string, unknown> & { children?: ReactNode; className?: string };

const names = new Map(Object.entries(classes).map(([name, hashed]) => [hashed, name]));

/** The shapes of a cover as text. They are paths and groups, with classes for the colours. */
export function svgOf(node: ReactNode, styles: Map<string, string>): string {
  if (Array.isArray(node)) return node.map((one) => svgOf(one, styles)).join('');
  if (!node || typeof node !== 'object' || !('props' in node)) return '';
  const { type, props } = node as ReactElement<Props>;
  if (typeof type === 'function') {
    return svgOf((type as (props: Props) => ReactNode)(props), styles);
  }
  const { children, className, ...rest } = props;
  const inside = svgOf(children, styles);
  if (typeof type !== 'string') return inside;
  const style = styles.get(names.get(className ?? '') ?? '');
  const given = Object.entries({ ...rest, ...(style ? { style } : {}) });
  return `<${type}${given.map(([name, value]) => ` ${name}="${value}"`).join('')}>${inside}</${type}>`;
}

export function pictureOf(width: number, height: number, inside: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${inside}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/** The cover of an article, without the parts that a wide window shows on the right. */
export function coverPicture(cover: ReactNode, kit: string): string {
  return pictureOf(1200, 200, svgOf(cover, coverStyles(kit)));
}

/** The chart of the live check: a value that stayed one piece, or one that broke. */
export function chartPicture(broken: boolean): string {
  const lines = Array.from({ length: 49 }, (_, at) => `M${at * 25} 0V200`).join('');
  const boxes = broken ? [96, 230, 280, 96, 308] : [700];
  let x = 75;
  const pieces = boxes.map((width) => {
    const piece = stepped({ x, y: 50, width, height: 100 }, 10);
    x += width + 10;
    return piece;
  });
  const fill = colourOf(broken ? 'breach' : 'thread');
  return pictureOf(
    1200,
    200,
    `<path fill="${colourOf('chart')}" d="M0 0H1200V200H0Z"/><path stroke="${colourOf('chart-line')}" d="${lines}"/><path fill="${fill}" d="${pieces.join('')}"/>`,
  );
}
