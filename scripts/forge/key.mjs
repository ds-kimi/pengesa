// The routes an app declares and the dangerous calls it writes, by the
// spellings the measured apps use.
import { nameOf, walk } from './parse.mjs';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const CALLS = [
  /(?:^|\.)(?:client|tx|prisma)(?:\.[\w?]+)?\.(?:\$?(?:find|create|update|delete|upsert|count|aggregate|groupBy|queryRaw|executeRaw)\w*|\$transaction)$/,
  /^(?:User|Session)\.(?:find|delete|update|create|count)\w*$/,
  /(?:^|\.)user\.save$/,
  /collection\.(?:distinct|countDocuments|find\w*|insert\w*|delete\w*)$/,
  /payload\.(?:db\.)?(?:find|create|update|delete|count)\w*$/,
  /^(?:globalThis\.)?fetch$|^axios(?:\.\w+)?$/,
  /^(?:fs|fsp|promises)\.(?:promises\.)?(?:read|write|unlink|rename|rm|append|open|copy|createRead|createWrite)\w*$/,
  /\.(?:sendFile|download)$/,
  /^(?:exec|spawn|execSync|execFile|child_process\.\w+)$/,
];

function exportedNames({ declaration, specifiers }) {
  if (declaration?.type === 'FunctionDeclaration') return [declaration.id.name];
  const names = declaration?.declarations?.flatMap(
    ({ id }) => id.name ?? id.properties.map(({ value }) => value.name),
  );
  return names ?? specifiers.map(({ exported }) => exported.name);
}

/** The route handlers a Next.js file exports, as `GET path/route.ts`. */
function nextRoutes({ file, program }) {
  if (!/(?:^|\/)app\/(?:.*\/)?route\.[jt]sx?$/.test(file)) return [];
  const names = program.body
    .filter(({ type }) => type === 'ExportNamedDeclaration')
    .flatMap(exportedNames);
  return names.filter((name) => METHODS.includes(name)).map((name) => `${name} ${file}`);
}

/** `app.get('/x', …)` of Express, as `GET /x`. */
function expressRoute(name, args) {
  const verb = /^app\.(get|post|put|delete|patch|head|all)$/.exec(name)?.[1];
  if (!verb || args.length < 2) return [];
  return [`${verb.toUpperCase()} ${args[0].value ?? `/(${args[0].name})`}`];
}

export function keyOf(files) {
  const routes = new Set(files.flatMap(nextRoutes));
  const calls = new Map();
  for (const { file, text, program, line } of files) {
    const inBrowser = /^\s*['"]use client/.test(text);
    walk(program, (node) => {
      const callee = node.type === 'CallExpression' ? node.callee : undefined;
      if (!callee) return;
      const name = nameOf(callee);
      for (const route of expressRoute(name, node.arguments)) routes.add(route);
      const at = `${file}:${line((callee.property ?? callee).start)}`;
      if (!inBrowser && CALLS.some((pattern) => pattern.test(name))) calls.set(at, name);
    });
  }
  return { routes, calls };
}
