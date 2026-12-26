// What the measurement of `pengesa forge map` knows of an app, read with a
// real parser: none of the map's own code is used, or it would agree with itself.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { parseSync } from 'oxc-parser';

const SKIP =
  /^(?:node_modules|\..*|dist|build|out|coverage|public|static|tests?|__tests__|cypress|e2e|migrations)$/;
const CODE = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const NOT_CODE = /\.d\.[cm]?ts$|\.(?:test|spec|stories)\.|\.config\.\w+$/;

function list(root, dir = root) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    // Scripts at the root are run by a developer, not by the app.
    const isTool = dir === root && name === 'scripts';
    if (statSync(path).isDirectory()) return isTool || SKIP.test(name) ? [] : list(root, path);
    return CODE.test(name) && !NOT_CODE.test(name)
      ? [relative(root, path).replaceAll(sep, '/')]
      : [];
  });
}

/** Every file of the app: its path, its tree, and the line of an offset. */
export function readApp(root) {
  return list(root).map((file) => {
    const text = readFileSync(join(root, file), 'utf8');
    const { program } = parseSync(file, text);
    const line = (offset) => text.slice(0, offset).split('\n').length;
    return { file, text, program, line };
  });
}

export function walk(node, visit) {
  if (Array.isArray(node)) {
    for (const each of node) walk(each, visit);
    return;
  }
  if (!node || typeof node !== 'object') return;
  if (node.type) visit(node);
  for (const key in node) if (typeof node[key] === 'object') walk(node[key], visit);
}

/** `a.b().c` for the function a call names. */
export function nameOf(node) {
  if (node?.type === 'Identifier') return node.name;
  if (node?.type === 'ThisExpression') return 'this';
  if (node?.type === 'MemberExpression')
    return `${nameOf(node.object)}.${node.property.name ?? node.property.value ?? '?'}`;
  if (node?.type === 'CallExpression') return `${nameOf(node.callee)}()`;
  const inner = node?.argument ?? node?.expression;
  return inner ? nameOf(inner) : '?';
}
