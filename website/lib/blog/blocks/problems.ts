import { type Node, textOf, walk } from '../../markdown/tree.ts';
import { blockRules, ruleOf } from './rules.ts';
import { attributesOf } from './value.ts';

const PARTS = new Set(
  Object.values(blockRules).flatMap((rule) => ('holds' in rule ? rule.holds : [])),
);

/** What is wrong with the attributes of a block. */
export function blockProblems(node: Node): string[] {
  const { needs = {}, may = {} } = ruleOf(node.name) ?? {};
  const given = attributesOf(node);
  const unknown = Object.keys(given).filter((name) => !Object.hasOwn({ ...needs, ...may }, name));
  const wrong = Object.entries({ ...needs, ...may }).flatMap(([name, test]) => {
    if (given[name] === undefined) return needs[name] ? [`<${node.name}> needs ${name}`] : [];
    const problem = test(given[name]);
    return problem ? [`${name} ${problem}`] : [];
  });
  return [...unknown.map((name) => `<${node.name}> takes no ${name}`), ...wrong];
}

/** What is directly inside, looking through the paragraph that Markdown puts around a line. */
function insideOf(node: Node): Node[] {
  const inside = (node.children ?? []).flatMap((child) =>
    child.type === 'paragraph' ? (child.children ?? []) : [child],
  );
  return inside.filter((child) => child.type !== 'text' || textOf(child).trim());
}

/** Parts that are not in their block, and blocks that hold something else than their parts. */
export function placeProblems(tree: Node): { node: Node; problem: string }[] {
  const placed = new Set<Node>();
  const found = [...walk(tree)].flatMap((node) => {
    const holds = ruleOf(node.name)?.holds;
    if (!holds) return [];
    const inside = insideOf(node);
    for (const child of inside) if (child.name === holds) placed.add(child);
    const good = inside.length > 1 && inside.every((child) => child.name === holds);
    return good
      ? []
      : [{ node, problem: `<${node.name}> holds two or more <${holds}>, nothing else` }];
  });
  const lost = [...walk(tree)].filter(({ name }) => name && PARTS.has(name));
  return [
    ...found,
    ...lost
      .filter((node) => !placed.has(node))
      .map((node) => ({ node, problem: `<${node.name}> is not inside its block` })),
  ];
}
