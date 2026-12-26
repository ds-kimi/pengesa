import type { Module } from '../../modules/load.ts';
import type { Decl } from '../../read/declare.ts';
import type { Target } from '../resolve.ts';
import { type Nearest, nearest, once } from './nearest.ts';

const declarations = new WeakMap<Module, Nearest<Decl>>();
const holders = new WeakMap<Module, Nearest<Decl>>();
const above = new WeakMap<Decl, Decl>();
const scoped = new WeakMap<Decl[], Nearest<Decl>>();

const everyIn = ({ decls }: Module) => [...decls.values()].flat();

/** The smallest declaration that holds the token `at`. */
export function declarationAt(module: Module, at: number): Decl | undefined {
  return once(declarations, module, () => nearest(everyIn(module), (decl) => decl))(at);
}

/** What the file itself means by `name` at the token `at`: the nearest declaration. */
export function declaredAs({ decls }: Module, name: string, at: number): Decl | undefined {
  const list = decls.get(name);
  if (!list) return undefined;
  const whole = { from: 0, to: Number.POSITIVE_INFINITY };
  return once(scoped, list, () => nearest(list, ({ scope }) => scope ?? whole))(at);
}

/** `this` is the class, or the object, whose method the code is in. `super` is it without its own methods. */
export function aroundThis(module: Module, at: number, isSuper = false): Target | undefined {
  const withMembers = () => everyIn(module).filter(({ members }) => members.size > 0);
  const decl = once(holders, module, () => nearest(withMembers(), (one) => one))(at);
  if (!decl || !isSuper) return decl && { module, decl };
  return { module, decl: once(above, decl, () => ({ ...decl, members: new Map() })) };
}
