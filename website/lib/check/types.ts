import type { SqlDialect } from '../../../packages/core/src/detect/sql/inject.ts';
import type { Part } from '../../components/ui/query/parts.ts';

export type Dialect = SqlDialect;

/** How the application of the example puts the value in its query. */
export type Way = 'pasted' | 'doubled' | 'number' | 'parameter';

export interface Setting {
  way: Way;
  dialect: Dialect;
}

/** All that the visitor can change. */
export interface Input extends Setting {
  value: string;
}

export interface Answer {
  /** What pengesa does with the query, not what one may think of the value. */
  reported: boolean;
  headline: string;
  detail: string;
  /** The words of the detector itself, as they are in the event it writes. */
  reason?: string;
  lines: Part[][];
}
