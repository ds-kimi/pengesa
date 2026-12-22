import { inWords, majorsOf } from '../../code/versions.ts';
import { type Feature, features, type Read, type Run } from '../../list.ts';
import { soon } from './names.ts';

function row(feature: Feature, run: Run, read: Read): string {
  const versions = run.package ? ` ${inWords(majorsOf(run.package, read))}` : '';
  const name = `[${run.app}](${feature.guide})${versions}${soon(feature)}`;
  return `| ${[name, run.runtime, ...run.layers, run.entry].join(' | ')} |`;
}

export function frameworkTable(read: Read): string {
  return [
    '| Framework | Runtime | Request layer | Sink layer | Developer layer | Entry |',
    '|---|---|---|---|---|---|',
    ...features(read).flatMap((one) => (one.runs ?? []).map((run) => row(one, run, read))),
  ].join('\n');
}
