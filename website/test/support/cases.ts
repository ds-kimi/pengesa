import { readdirSync, readFileSync } from 'node:fs';
import type { CorpusCase, SinkCall } from '../../../packages/core/src/replay/types.ts';

const corpus = new URL('../../../corpus/', import.meta.url);

/** The recorded requests of the repository, by id. */
export const corpusCases: ReadonlyMap<string, CorpusCase> = new Map(
  ['attacks', 'benign', 'bypass'].flatMap((kind) =>
    readdirSync(new URL(`${kind}/`, corpus)).flatMap((name) => {
      const file = new URL(`${kind}/${name}`, corpus);
      const cases = JSON.parse(readFileSync(file, 'utf8')) as CorpusCase[];
      return cases.map((one): [string, CorpusCase] => [one.id, one]);
    }),
  ),
);

/** As a person reads it. A character that cannot be seen stays encoded. */
function readable(url: string): string {
  const [path = '', ...query] = url.split('?');
  const text = [path, ...query.map((part) => part.replaceAll('+', ' '))].join('?');
  return decodeURIComponent(text.replace(/%(?=[01][0-9a-f])/gi, '%25'));
}

function showRequest({ method, url, headers = {}, body }: CorpusCase['request']): string {
  const shown = Object.entries(headers).filter(
    ([name, value]) => name !== 'content-type' && !`${value}`.startsWith('Mozilla/5.0 (Macintosh'),
  );
  const lines = [`${method} ${readable(url)}`, ...shown.map((header) => header.join(': '))];
  return body ? [...lines, '', body].join('\n') : lines.join('\n');
}

function showSink(call: SinkCall): string {
  if (call.kind === 'outbound') return `connects to ${call.argument.host}`;
  if (call.kind === 'tenant') {
    const { argument, tenant, values = [] } = call;
    return `${argument}\nvalues: ${values.join(', ')}\naccount of the request: ${tenant}`;
  }
  return typeof call.argument === 'string' ? call.argument : JSON.stringify(call.argument);
}

/** The text of a case in the documentation, with the call that the app makes or without it. */
export function showCase({ request, sink }: CorpusCase, withSink: boolean): string {
  return showRequest(request) + (sink && withSink ? `\n\n${showSink(sink)}` : '');
}
