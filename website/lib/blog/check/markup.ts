import type { Attribute, Node } from '../../markdown/tree.ts';
import { blockProblems } from '../blocks/problems.ts';
import { ruleOf } from '../blocks/rules.ts';
import { importedFrom, isDataProgram } from '../syntax/data.ts';

const SMALL_TAGS = ['abbr', 'br', 'kbd', 'sub', 'sup'];
const REFUSED = /^(?:on[A-Z]?.*|style|ref|key|dangerouslySetInnerHTML|srcDoc|srcSet)$/i;
const ELSEWHERE = /^\s*(?:[a-z][a-z\d+.-]*:|\/\/)/i;

function attributeProblem({ type, name = '', value }: Attribute): string | undefined {
  if (type !== 'mdxJsxAttribute') return 'attributes are written one by one, not with {...}';
  if (REFUSED.test(name)) return `the attribute ${name} is not allowed in a post`;
  if (value && typeof value === 'object') {
    return isDataProgram(value.data?.estree) ? undefined : `${name} has to be data, not code`;
  }
  const isAddress = /^(?:src|href|poster|action|data)$/i.test(name);
  return isAddress && ELSEWHERE.test(value ?? '') ? `${name} leads out of the site` : undefined;
}

function elementProblems(node: Node, imported: ReadonlyMap<string, string>): string[] {
  const { name, attributes = [] } = node;
  const own = imported.has(name ?? '');
  const known = own || SMALL_TAGS.includes(name ?? '') || ruleOf(name) !== undefined;
  const problems = attributes.map(attributeProblem).filter((one) => one !== undefined);
  if (!known) problems.unshift(`<${name ?? ''}> is not a block, nor imported from this folder`);
  // What the attributes hold is only read once it is known to be data.
  if (!own && !problems.length && ruleOf(name)) problems.push(...blockProblems(node));
  const described = attributes.some((one) => one.name === 'description' && one.value);
  if (own && !described) {
    problems.push(`<${name}> needs a description: what it shows, for who does not see it`);
  }
  return problems;
}

function importProblems(node: Node): string[] {
  const body = (node.data?.estree?.body ?? []) as Parameters<typeof importedFrom>[0][];
  const plain = body.every((statement) => importedFrom(statement));
  return plain ? [] : ["only import { Name } from './file.tsx' of this folder is allowed"];
}

/** What a post must not do in its text, read from its syntax tree. */
export function markupProblems(node: Node, imported: ReadonlyMap<string, string>): string[] {
  if (node.type === 'mdxjsEsm') return importProblems(node);
  if (node.type.startsWith('mdxJsx')) return elementProblems(node, imported);
  if (/^mdx(?:Flow|Text)Expression$/.test(node.type)) {
    return isDataProgram(node.data?.estree) ? [] : ['braces hold data or a comment, not code'];
  }
  // Its address is elsewhere in the text, where it looks like the one of a link.
  if (node.type === 'imageReference') {
    return [
      `![${node.alt ?? ''}][${node.label}] has to have its address beside it: ![text](./name.png)`,
    ];
  }
  if (node.type === 'heading' && node.depth === 1) {
    return ['the title is in the first lines: headings of the text start with ##'];
  }
  return node.type === 'html' ? ['HTML is not allowed'] : [];
}
