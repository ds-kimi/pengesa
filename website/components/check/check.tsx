import { answer } from '../../lib/check/answer.ts';
import type { Example } from '../../lib/check/examples.ts';
import { LiveCheck } from './live-check.tsx';

/** The live check, with the answer to its first value worked out during the build. */
export function Check({ start }: { start: Example }) {
  return <LiveCheck start={start} still={answer(start.value, start)} />;
}
