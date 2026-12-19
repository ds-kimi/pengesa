import { stdoutSink } from 'pengesa';
import { register as pengesa } from 'pengesa/next';
import { fileSink } from 'pengesa/node';
import { shopConfig } from './lib/pengesa-config';

// Events go to stdout, where `attack.mjs` reads them, and to
// `.pengesa/events.jsonl`, where `npx pengesa dashboard` and `report` look.
export function register() {
  pengesa(shopConfig(), { sinks: [stdoutSink(), fileSink()] });
}
