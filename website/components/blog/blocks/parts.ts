import { Children, isValidElement, type ReactNode } from 'react';

interface Part {
  title?: string;
  right?: boolean;
  why?: string;
  children?: ReactNode;
}

/**
 * What the parts of a block were given: a `Tab` or an `Option` draws nothing itself, its block
 * reads it. `pnpm post check` has made sure that there is nothing else inside.
 */
export function partsOf(children: ReactNode): (Part & { key: string })[] {
  return Children.toArray(children)
    .filter((child) => isValidElement<Part>(child))
    .map((child) => ({ ...child.props, key: String(child.key) }));
}

export const Part = (_: Part): null => null;
