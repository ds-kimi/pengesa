/** The size that the networks ask for. */
export const shareSize = { width: 1200, height: 630 };

/** Where the picture of a page is, for who shares its address. */
export function sharePath(path: string): string {
  return `/share${path === '/' ? '/home' : path}.png`;
}
