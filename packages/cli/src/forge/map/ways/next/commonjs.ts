import type { App, Module } from '../../modules/load.ts';
import { placeOfTarget } from '../../reach/follow.ts';
import type { Node } from '../../reach/signature.ts';
import { nodeAt } from '../way.ts';

/** `module.exports = { GET }`. */
export function inCommonJs(app: App, module: Module, name: string): Node | undefined {
  const link = module.exports.get(name === 'default' ? '' : 'default');
  if (!link || !('local' in link) || link.local !== 'exports.default') return undefined;
  const code = placeOfTarget(app, { module }, [name]);
  if (!code || 'package' in code || code.rest.length) return undefined;
  return nodeAt(code.module, name, code.span);
}
