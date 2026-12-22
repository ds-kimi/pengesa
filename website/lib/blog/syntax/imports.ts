import { type Node, walk } from '../../markdown/tree.ts';
import { importedFrom } from './data.ts';

/** The components that a post takes from its own folder, and the file of each. */
export function importsOf(tree: Node): Map<string, string> {
  const found = new Map<string, string>();
  for (const node of walk(tree)) {
    if (node.type !== 'mdxjsEsm') continue;
    for (const statement of (node.data?.estree?.body ?? []) as never[]) {
      const { file, names } = importedFrom(statement) ?? { file: '', names: [] };
      for (const name of names) found.set(name, file);
    }
  }
  return found;
}
