import type { Dialect, Input, Way } from './types.ts';

const WAYS: Way[] = ['pasted', 'doubled', 'number', 'parameter'];
const DIALECTS: Dialect[] = ['postgres', 'mysql', 'sqlite'];
const LONGEST = 120;

/** In the `#` part of the address, which a browser never sends to a server. */
export function toHash({ value, way, dialect }: Input): string {
  return `#${new URLSearchParams({ value, app: way, db: dialect })}`;
}

/** An address can be written by anybody: what is not one of our words is refused. */
export function fromHash(hash: string): Input | undefined {
  const fields = new URLSearchParams(hash.slice(1));
  const value = fields.get('value');
  const way = WAYS.find((name) => name === fields.get('app'));
  const dialect = DIALECTS.find((name) => name === fields.get('db'));
  if (value === null || !way || !dialect) return undefined;
  return { value: value.replace(/[\r\n]+/g, ' ').slice(0, LONGEST), way, dialect };
}
