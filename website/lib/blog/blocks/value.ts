import type { Attribute, Node, Script } from '../../markdown/tree.ts';

/** The value of an expression that `isData` accepts. */
function readValue(node: Script): unknown {
  switch (node.type) {
    case 'Literal':
      return node.value;
    case 'TemplateLiteral':
      return (node.quasis as { value: { cooked: string } }[]).map((one) => one.value.cooked).join();
    case 'UnaryExpression':
      return -Number(readValue(node.argument as Script));
    case 'ArrayExpression':
      return (node.elements as Script[]).map(readValue);
    case 'ObjectExpression':
      return Object.fromEntries(
        (node.properties as { key: Script; value: Script }[]).map(({ key, value }) => [
          String(key.name ?? key.value),
          readValue(value),
        ]),
      );
    default:
      return undefined;
  }
}

function given({ value }: Attribute): unknown {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value;
  const [first] = (value.data?.estree?.body ?? []) as { expression: Script }[];
  return first && readValue(first.expression);
}

export type Given = Record<string, unknown>;

/** What a block receives, read from the text of the post without running it. */
export function attributesOf({ attributes = [] }: Node): Given {
  return Object.fromEntries(attributes.map((one) => [one.name ?? '', given(one)]));
}
