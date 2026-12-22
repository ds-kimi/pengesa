import { type Chain, chainsOf } from '../read/chains.ts';
import { type Decl, declarationsOf } from '../read/declare.ts';
import type { Span } from '../read/expression.ts';
import { readSource, type Source } from '../read/lex/tokens.ts';
import { addExportedValues } from './exported.ts';
import { aliasesOf } from './find/aliases.ts';
import type { Locator } from './find/locate.ts';
import { type Package, packageOf, packagesOf } from './find/packages.ts';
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
  nextRoots: string[];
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
  const { files, manifests, ...rest } = findFiles(root);
  const packages = packagesOf(root, manifests);
  const aliases = aliasesOf(
    root,
    packages.map(({ dir }) => dir),
  );
  const modules = new Map<string, Module>();
  for (const path of files) {
    const own = packageOf(packages, path);
    modules.set(path, { ...readModule(path, readText(root, path)), ...(own && { package: own }) });
  }
  const locator = { files: new Set(files), packages, aliases };
  return { root, modules, packages, locator, ...rest };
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
