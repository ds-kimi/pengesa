import type { Module } from '../../modules/load.ts';
import type { Decl } from '../../read/declare.ts';
import type { Target } from '../resolve.ts';

/** `this` is the class, or the object, whose method the code is in. `super` is it without its own methods. */
export function aroundThis(module: Module, at: number, isSuper = false): Target | undefined {
  let nearest: Decl | undefined;
  for (const list of module.decls.values()) {
    for (const decl of list) {
      const holds = decl.members.size > 0 && decl.from <= at && at <= decl.to;
      if (holds && (!nearest || decl.from > nearest.from)) nearest = decl;
    }
  }
  return nearest && { module, decl: isSuper ? { ...nearest, members: new Map() } : nearest };
}
