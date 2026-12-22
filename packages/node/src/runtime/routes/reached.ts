import { currentContext } from '../../context/context.ts';
import { isRecording } from './calls.ts';

/** Notes that the request being served reached the hook `name`, for the routes inventory. */
export function noteReached(name: string): void {
  const context = currentContext();
  if (!context || context.job !== undefined || !isRecording()) return;
  context.reached ??= new Set();
  context.reached.add(name);
}
