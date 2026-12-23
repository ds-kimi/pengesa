import type { UserValue } from '../../../request/body/types.ts';
import type { NoSqlInjection } from '../inject.ts';
import { withParsedJson } from '../values.ts';
import type { FieldOperator } from './operators.ts';
import { placesOf, type Sent } from './sent.ts';

export interface PrismaInjection extends NoSqlInjection {
  /** True when the application seems to let its clients write filters: reported, never blocked. */
  unsure: boolean;
}

// The name an application gives to what its clients may filter on.
const FILTER = /^(?:where|query|search|criteria|conditions?|AND|OR|NOT)$|filters?$/i;

const isFilter = ({ above }: Sent): boolean => above.some((name) => FILTER.test(name));

/**
 * Looks, among the operators of a Prisma call, for an operator the request
 * supplied on a text field: `{ password: { not: '' } }` where the
 * application expected `{ password: '...' }`. One that came inside
 * something named a filter is reported as unsure, unless the request holds
 * it somewhere else as well.
 */
export function detectPrismaInjection(
  operators: readonly FieldOperator[],
  values: readonly UserValue[],
): PrismaInjection | undefined {
  if (!operators.length) return undefined;
  const sent = withParsedJson(values);
  let unsure: PrismaInjection | undefined;
  for (const one of operators) {
    const places = placesOf(one, sent);
    const [first] = places;
    if (!first) continue;
    const sure = places.find((place) => !isFilter(place));
    const what = one.operator ? `operator ${one.operator}` : 'an empty filter';
    const reason = `${what} on ${one.field} came from the request`;
    if (sure) return { reason, value: sure.value, unsure: false };
    const how = 'inside a filter: allow this path if clients may write filters here';
    unsure ??= { reason: `${reason}, ${how}`, value: first.value, unsure: true };
  }
  return unsure;
}
