import { graphqlValues, isGraphqlField } from '../../../request/body/parse/graphql.ts';
import { isReached, type Limit } from '../../../request/body/types.ts';

/** Past this length the start of a key path is all that is kept. */
const MAX_PATH = 256;

/** Where each value of a JSON body stands: its name or index, and the container it is in. */
export interface Tree {
  labels: Array<string | number>;
  up: number[];
}

/** The dotted path of the value `at`, as `flattenJson` writes it. */
export function pathIn({ labels, up }: Tree, at: number): string {
  const names: Array<string | number> = [];
  let length = 0;
  for (let one = at; one > 0 && length < MAX_PATH; one = up[one] as number) {
    names.push(labels[one] as string | number);
    length += String(labels[one]).length + 1;
  }
  return names.reverse().join('.');
}

/** Adds a place to `tree`, whose first one is the body itself. */
export function addPlace({ labels, up }: Tree, label: string | number, parent: number): number {
  up.push(parent);
  return labels.push(label) - 1;
}

/** Gets a text and where it stands; `isName` for the name of a field. */
export type Take = (text: string, at: number, isName: boolean) => void;

function takeLeaf(leaf: unknown, label: string | number, at: number, take: Take, limit: Limit) {
  if (typeof leaf === 'number' || typeof leaf === 'boolean') return take(String(leaf), at, false);
  if (typeof leaf !== 'string') return;
  take(leaf, at, false);
  // As in `flattenJson`: the arguments of a server action, and a GraphQL document.
  if (leaf.startsWith('$$')) take(leaf.slice(1), at, false);
  if (isGraphqlField(String(label), leaf))
    for (const { value } of graphqlValues(leaf, 'body', limit)) take(value, at, false);
}

/**
 * Every text of parsed JSON, in no particular order. `flattenJson` makes an
 * object and a path for each; a list of 100,000 numbers takes several times
 * longer that way, and a path is only asked for when a value is found.
 */
export function eachText(root: unknown, tree: Tree, take: Take, limit: Limit): void {
  const stack: Array<[node: unknown, at: number]> = [[root, 0]];
  if (!root || typeof root !== 'object') takeLeaf(root, '', 0, take, limit);
  for (let next = stack.pop(); next; next = stack.pop()) {
    const [node, home] = next;
    if (!node || typeof node !== 'object') continue;
    const names = Array.isArray(node) ? undefined : Object.keys(node);
    const size = names ? names.length : (node as unknown[]).length;
    for (let i = 0; i < size; i++) {
      if (isReached(limit, tree.up.length)) return;
      const label = names ? (names[i] as string) : i;
      const at = addPlace(tree, label, home);
      const child = (node as Record<string | number, unknown>)[label];
      if (names) take(label as string, at, true);
      if (child && typeof child === 'object') stack.push([child, at]);
      else takeLeaf(child, label, at, take, limit);
    }
  }
}
