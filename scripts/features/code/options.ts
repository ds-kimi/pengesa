import { parseSync } from 'oxc-parser';
import type { Read } from '../list.ts';

/** The objects an application writes to set pengesa up, and the files that declare them. */
const SETTINGS: Array<[file: string, name: string]> = [
  ['packages/core/src/config/types.ts', 'PengesaConfig'],
  ['packages/core/src/engine/engine.ts', 'EngineOptions'],
  ['packages/node/src/install.ts', 'InstallOptions'],
  ['packages/next/src/proxy/with-pengesa.ts', 'ProxyOptions'],
  ['packages/fetch/src/guard.ts', 'FetchOptions'],
  ['packages/hono/src/shapes.ts', 'HonoOptions'],
];
/** Given by the adapters and by tests, not by an application. */
const INTERNAL = ['env', 'now', 'countsFailures'];

// biome-ignore format: a node of the syntax tree, of which only these fields are read
interface Node { type: string; [key: string]: unknown }

/**
 * The object type behind a member: written in place, in a list, or declared in
 * the same file. One made of several, `A & (B | C)`, has the members of each.
 */
function objectOf(type: Node | undefined, declared: Map<string, Node[]>): Node[] | undefined {
  if (type?.type === 'TSTypeLiteral') return type.members as Node[];
  if (type?.type === 'TSTypeReference') return declared.get((type.typeName as Node).name as string);
  if (type?.type === 'TSUnionType' || type?.type === 'TSIntersectionType') {
    const all = (type.types as Node[]).flatMap((one) => objectOf(one, declared) ?? []);
    return all.length ? all : undefined;
  }
  const inner = type?.type === 'TSArrayType' ? type.elementType : type?.typeAnnotation;
  return inner ? objectOf(inner as Node, declared) : undefined;
}

function leaves(members: Node[], declared: Map<string, Node[]>, before = ''): string[] {
  return members.flatMap((member) => {
    if (member.type !== 'TSPropertySignature') return [];
    const name = before + ((member.key as Node).name as string);
    const under = objectOf(member.typeAnnotation as Node | undefined, declared);
    return under ? leaves(under, declared, `${name}.`) : [name];
  });
}

/** Every setting, with the object it is in: `deny.ips`. */
export function optionsOf(read: Read): string[] {
  const all = SETTINGS.flatMap(([file, name]) => {
    const declared = new Map<string, Node[]>();
    for (const node of parseSync(file, read(file)).program.body as unknown as Node[]) {
      const inside = (node.declaration ?? node) as Node;
      if (inside.type !== 'TSInterfaceDeclaration') continue;
      declared.set((inside.id as Node).name as string, (inside.body as Node).body as Node[]);
    }
    const members = declared.get(name);
    if (!members)
      throw new Error(`${file} has no interface ${name}: scripts/features/code/options.ts`);
    return leaves(members, declared);
  });
  return [...new Set(all)].filter((name) => !INTERNAL.includes(name));
}
