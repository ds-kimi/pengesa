import { walk } from './parse.mjs';

function namesIn(node) {
  const names = new Set();
  walk(node, ({ type, name, value }) => {
    if (type === 'Identifier' || type === 'JSXIdentifier') names.add(name);
    if (type === 'Literal' && typeof value === 'string') names.add(value);
  });
  return names;
}

/** True when a piece of code holds the name `next`, or `call` itself when there is none. */
export function holds({ file, node, line }, next, call) {
  if (next !== undefined) {
    node.names ??= namesIn(node);
    return node.names.has(next);
  }
  return file === call.file && line(node.start) <= call.line && call.line <= line(node.end);
}
