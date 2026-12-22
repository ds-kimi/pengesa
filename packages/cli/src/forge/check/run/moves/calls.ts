import { resolve } from 'node:path';
import {
  bareHost,
  type CaseCalls,
  type DetectorCalls,
  type DetectorKind,
  sqlCall,
} from '@pengesa/core';

type OfKind<T extends { [K in DetectorKind]: unknown }> = {
  [K in DetectorKind]: { kind: K; call: T[K] };
}[DetectorKind];

/** A dangerous call as a detector is given it. */
export type Call = OfKind<DetectorCalls>;

/** The call of a case, filled in as the hooks of a running app do. */
export function callOf(given: OfKind<CaseCalls>): Call {
  switch (given.kind) {
    case 'sql': {
      const { text, values, dialect = 'postgres' } = given.call;
      return { kind: 'sql', call: sqlCall(text, values, { dialect }) };
    }
    case 'mongo': {
      const { collection, method, filter, update } = given.call;
      return { kind: 'mongo', call: { collection, method, filter, update } };
    }
    case 'shell': {
      const { command, args } = given.call;
      return { kind: 'shell', call: { command, args: args ?? [], shell: args === undefined } };
    }
    case 'file':
      return {
        kind: 'file',
        call: { path: resolve(given.call.path), op: given.call.op ?? 'read' },
      };
    case 'outbound': {
      const { host, port } = given.call;
      return { kind: 'outbound', call: { host: bareHost(host), port } };
    }
    case 'request':
      return given;
  }
}
