import type { Script } from '../../markdown/tree.ts';

const isScript = (value: unknown): value is Script =>
  typeof value === 'object' && value !== null && typeof (value as Script).type === 'string';

function everyData(value: unknown): boolean {
  return Array.isArray(value) && value.every(isData);
}

/**
 * Whether an expression of a post is only data: text, numbers, lists and objects of them.
 * A list of what is allowed, because a list of what is dangerous is never complete.
 */
export function isData(node: unknown): boolean {
  if (!isScript(node)) return false;
  switch (node.type) {
    case 'Literal':
      return node.regex === undefined;
    case 'TemplateLiteral':
      return everyData(node.expressions);
    case 'UnaryExpression':
      return node.operator === '-' && isData(node.argument);
    case 'ArrayExpression':
      return everyData(node.elements);
    case 'ObjectExpression':
      return everyData(node.properties);
    case 'Property':
      return node.kind === 'init' && !node.computed && !node.method && isData(node.value);
    default:
      return false;
  }
}

/** Whether what is between braces is data, or a comment. */
export function isDataProgram(program: Script | null | undefined): boolean {
  const body = program?.body;
  if (!Array.isArray(body)) return false;
  return body.every((one) => one.type === 'ExpressionStatement' && isData(one.expression));
}

/** The components that an import brings, or nothing when it is not a plain `import { A } from './a.tsx'`. */
export function importedFrom(node: Script): { file: string; names: string[] } | undefined {
  const file = isScript(node.source) ? node.source.value : undefined;
  if (node.type !== 'ImportDeclaration' || typeof file !== 'string') return undefined;
  if (!/^\.\/[\w-]+\.tsx$/.test(file) || !Array.isArray(node.specifiers)) return undefined;
  const names = node.specifiers.flatMap((one) =>
    one.type === 'ImportSpecifier' && one.imported.name === one.local.name ? [one.local.name] : [],
  );
  const all = names.length > 0 && names.length === node.specifiers.length;
  return all ? { file: file.slice(2), names } : undefined;
}
