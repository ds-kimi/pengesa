import { type Chain, chainsOf } from '../read/chains.ts';
import { type Decl, declarationsOf } from '../read/declare.ts';
import type { Span } from '../read/expression.ts';
import { readSource, type Source } from '../read/lex/tokens.ts';
import { addExportedValues } from './exported.ts';
import { aliasesOf } from './find/aliases.ts';
import { type Locator, locate } from './find/locate.ts';
import { type Package, packageOf, packagesOf } from './find/packages.ts';
import { sort } from './find/walk/entry.ts';
import { findFiles, readText } from './find/walk/walk.ts';
import { type Links, linksOf } from './imports.ts';

/** One file of the app, read. */
export interface Module extends Links {
  source: Source;
  decls: Map<string, Decl[]>;
  chains: Chain[];
  /** Tokens where the value of a `const { a, b } = value` starts. */
  opened: ReadonlySet<number>;
  /** What the file says before anything else: `use client`, `use server`. */
  directive?: string;
  package?: Package;
}

/** The whole app, read. */
export interface App {
  root: string;
  modules: Map<string, Module>;
  packages: Package[];
  locator: Locator;
  tooLarge: string[];
  /** Folders with a `next.config`. */
  nextRoots: string[];
  /** Those whose config names `pageExtensions`: `users.page.tsx` answers `/users`. */
  longEndings: string[];
  skipped: string[];
  stopped: boolean;
}

export function readModule(path: string, text: string): Module {
  const source = readSource(path, text);
  const decls = declarationsOf(source);
  const links = linksOf(source);
  addExportedValues(source, decls, links);
  const isText = source.toks.findIndex(({ k, v }) => k !== 's' && v !== ';');
  const said = source.toks
    .slice(0, Math.max(0, isText))
    .find(({ v }) => /^use (client|server)$/.test(v));
  const directive = said ? { directive: said.v } : {};
  const all = [...decls.values()].flat();
  const opened = new Set(all.flatMap(({ member, init }) => (member && init ? [init] : [])));
  return { source, decls, chains: chainsOf(source), opened, ...links, ...directive };
}

/** Reads every source file under `root`. */
export function loadApp(root: string): App {
  const found = findFiles(root);
  const { files, manifests, nextConfigs, tooLarge, skipped } = found;
  const packages = packagesOf(root, manifests);
  const aliases = aliasesOf(
    root,
    packages.map(({ dir }) => dir),
  );
  const modules = new Map<string, Module>();
  const locator = { files: new Set(files), packages, aliases };
  const aside = { ...locator, files: new Set(found.aside) };
  // Grows while it is read: a file left out by its name is code when code imports it.
  for (const path of files) {
    const own = packageOf(packages, path);
    const module = { ...readModule(path, readText(root, path)), ...(own && { package: own }) };
    modules.set(path, module);
    for (const more of importedFrom(module, locator, aside)) {
      aside.files.delete(more);
      sort(root, more, found);
      if (files.at(-1) === more) locator.files.add(more);
    }
  }
  const longEndings = nextConfigs.filter((path) => readText(root, path).includes('pageExtensions'));
  return {
    ...{ root, modules, packages, locator, tooLarge, skipped, stopped: found.stopped },
    nextRoots: nextConfigs.map(folderOf),
    longEndings: longEndings.map(folderOf),
  };
}

const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/** The files of `aside` that `module` imports. */
function importedFrom(module: Module, read: Locator, aside: Locator): Set<string> {
  const { source, imports, exports, stars, chains } = module;
  const links = [...imports.values(), ...exports.values()];
  const specs = new Set([...stars, ...links.flatMap((link) => ('spec' in link ? link.spec : []))]);
  for (const { root } of chains) {
    const said = /^(?:require|import)$/.test(root.name) && source.toks[(root.call ?? -2) + 1];
    if (said && said.k === 's') specs.add(said.v);
  }
  const from = source.path;
  const missing = [...specs].filter((spec) => spec && locate(read, spec, from) === undefined);
  return new Set(missing.flatMap((spec) => locate(aside, spec, from) ?? []));
}

/** The chains that start inside `span`, found without going through the whole file. */
export function chainsIn({ chains }: Module, { from, to }: Span): Chain[] {
  let low = 0;
  let high = chains.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((chains[middle] as Chain).at < from) low = middle + 1;
    else high = middle;
  }
  const found: Chain[] = [];
  for (let i = low; i < chains.length && (chains[i] as Chain).at <= to; i++)
    found.push(chains[i] as Chain);
  return found;
}
