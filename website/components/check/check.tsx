import { answer } from '../../lib/check/answer.ts';
import type { Input } from '../../lib/check/types.ts';
import { LiveCheck } from './live-check.tsx';

interface CheckProps {
  start: Input;
  plays?: boolean;
  shares?: boolean;
}

/** The live check, with the answer to its first value worked out during the build. */
export function Check({ start, ...rest }: CheckProps) {
  const { value, way, dialect } = start;
  const input = { value, way, dialect };
  return <LiveCheck start={input} still={answer(value, input)} {...rest} />;
}
