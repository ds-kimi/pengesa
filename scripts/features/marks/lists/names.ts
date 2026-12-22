import { type Feature, features, type Read } from '../../list.ts';

/** Behind what is not out yet: a feature, or the parts that a released one gets. */
export function soon({ since, next = [] }: Feature): string {
  if (since === 'next') return ' *(in the next release)*';
  const parts = next.map((name) => `\`${name}\``).join(', ');
  return parts && ` *(${parts} in the next release)*`;
}

/** The features with their guides. The frameworks are in a table of their own. */
export function featureList(read: Read): string {
  return features(read)
    .filter(({ runs }) => !runs)
    .map((one) => `- **[${one.name}](${one.guide})**${soon(one)}: ${one.text}`)
    .join('\n');
}

/** The names alone, for a page that is read by machines and has the guides elsewhere. */
export function names(read: Read): string {
  return features(read)
    .map((one) => `- ${one.name}${soon(one).replaceAll('*', '')}: ${one.text}`)
    .join('\n');
}
