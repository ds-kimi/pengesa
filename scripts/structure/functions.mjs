// Finds every function in a file with its length, and whether it counts
// toward the per-file limit (named functions and methods do, inline callbacks
// do not).
import { parseSync } from 'oxc-parser';

const FUNCTION_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
]);
const NAMING_PARENTS = new Set([
  'VariableDeclarator',
  'PropertyDefinition',
  'MethodDefinition',
  'Property',
  'AssignmentExpression',
  'ExportDefaultDeclaration',
]);

function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}

function lineOf(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

function walk(node, parent, visit) {
  if (Array.isArray(node)) {
    for (const child of node) walk(child, parent, visit);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  if (typeof node.type === 'string') visit(node, parent);
  for (const key of Object.keys(node)) {
    if (key !== 'parent' && typeof node[key] === 'object')
      walk(node[key], node.type ? node : parent, visit);
  }
}

/**
 * Parses `text` and returns `{ functions, classes, errors }`; each function is
 * `{ line, lines, counted }`.
 */
export function analyse(file, text) {
  const { program, errors } = parseSync(file, text);
  const starts = lineStarts(text);
  const functions = [];
  let classes = 0;
  walk(program, null, (node, parent) => {
    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') classes++;
    if (!FUNCTION_TYPES.has(node.type) || !node.body) return;
    const owner =
      parent?.type === 'MethodDefinition' || parent?.type === 'Property' ? parent : node;
    const line = lineOf(starts, owner.start);
    const lines = lineOf(starts, node.end) - line + 1;
    const counted = node.type === 'FunctionDeclaration' || NAMING_PARENTS.has(parent?.type);
    functions.push({ line, lines, counted });
  });
  return { functions, classes, errors };
}
