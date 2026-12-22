import { type Feature, features, type Read } from '../../list.ts';

export const soon = ({ since }: Feature): string =>
  since === 'next' ? ' *(in the next release)*' : '';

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
