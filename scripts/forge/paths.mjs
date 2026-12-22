// Confirms each path of the map: every function on the way holds the name of
// the next one, and the last one holds the call.
import { holds } from './holds.mjs';
import { walk } from './parse.mjs';

/** The name `node` gives to the code it holds. */
function givenName(node) {
  if (node.type === 'FunctionDeclaration') return node.id?.name;
  if (node.type === 'VariableDeclarator') return node.init ? node.id.name : undefined;
  if (node.type === 'Property' || node.type === 'MethodDefinition') return node.key?.name;
  if (node.type === 'AssignmentExpression') return node.left.property?.name;
  return undefined;
}

function piecesOf(files) {
  const pieces = new Map();
  for (const { file, program, line } of files) {
    walk(program, (node) => {
      const name = givenName(node);
      if (!name) return;
      const list = pieces.get(name) ?? [];
      pieces.set(name, list);
      list.push({ file, node, line });
    });
  }
  return pieces;
}

/** The functions a call goes through, `users.find.catch` being `find`. */
const namesOf = ({ via }) =>
  via.map((text) => text.split('.').findLast((name) => !/^(?:then|catch|finally)$/.test(name)));

/** How many of the map's paths the code confirms, and the steps it does not. */
export function checkPaths(files, ways) {
  const pieces = piecesOf(files);
  const known = new Map();
  const failed = new Map();
  const calls = ways.flatMap((way) => way.calls);
  for (const call of calls) {
    const names = namesOf(call);
    const wrong = names.findIndex((name, i) => {
      const next = names[i + 1];
      const key = `${name} > ${next ?? `${call.file}:${call.line}`}`;
      if (!known.has(key))
        known.set(key, !pieces.get(name)?.some((piece) => holds(piece, next, call)));
      return known.get(key);
    });
    const step = `${names[wrong]} > ${names[wrong + 1] ?? call.call}`;
    if (wrong >= 0) failed.set(step, (failed.get(step) ?? 0) + 1);
  }
  return { total: calls.length, failed };
}
