import type { BlockedResponse } from './blocked.ts';

const NAME = /^[!#$%&'*+.^_`|~\w-]+$/;
// What Node and `Headers` both accept in a header value.
const VALUE = /^[\t\x20-\x7e\x80-\xff]*$/;

/**
 * True when `answer` can be sent as it is. A status or a header the server
 * refuses throws while the block is written, from a promise nobody awaits:
 * the client would then be able to stop the process with one bad request.
 */
export function isUsable(answer: BlockedResponse | undefined): answer is BlockedResponse {
  if (!answer || typeof answer.body !== 'string') return false;
  const { status, contentType, headers } = answer;
  if (!Number.isInteger(status) || status < 200 || status > 599) return false;
  const fields = [['content-type', contentType], ...Object.entries(headers ?? {})];
  return fields.every(
    ([name, value]) => NAME.test(name as string) && typeof value === 'string' && VALUE.test(value),
  );
}
