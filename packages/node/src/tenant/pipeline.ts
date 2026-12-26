interface Stage {
  $match?: unknown;
  $geoNear?: { query?: unknown };
  $vectorSearch?: { filter?: unknown };
  $search?: unknown;
}

const MAX_DEPTH = 50;

/** True when a stage reads the counts of a search, which a `$match` behind it does not narrow. */
function readsCounts(value: unknown, depth = 0): boolean {
  if (typeof value === 'string') return value.startsWith('$$SEARCH_META');
  if (!value || typeof value !== 'object' || ArrayBuffer.isView(value)) return false;
  return depth > MAX_DEPTH || Object.values(value).some((one) => readsCounts(one, depth + 1));
}

/**
 * The filters every document a call returns has passed. A pipeline is read by
 * its first stage. The server takes a search only there, so then it is the
 * filter of the search, or a `$match` right behind it.
 */
export function filtersOf(method: string, filter: unknown): unknown[] {
  if (method !== 'aggregate') return [filter];
  const [first, ...rest] = (Array.isArray(filter) ? filter : []) as (Stage | undefined)[];
  const { $match, $geoNear, $vectorSearch, $search } = first ?? {};
  if (!($geoNear ?? $vectorSearch ?? $search)) return [$match];
  const behind = readsCounts(rest) ? undefined : rest[0]?.$match;
  return [$geoNear?.query, $vectorSearch?.filter, behind];
}
